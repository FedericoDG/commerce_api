import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, Customer, Product, User } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface OrderData {
  id: string;
  status: string;
}

interface OrderBody {
  success: boolean;
  data: OrderData;
}

describe('order cancellation', () => {
  const app = createApp();
  let admin: User;
  let adminToken: string;
  let staffToken: string;
  let customer: Customer;
  let product: Product;

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-cancel@example.com' });
    const staff: User = await createTestUser({ role: 'STAFF', email: 'staff-cancel@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);

    const category: Category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    customer = await getPrisma().customer.create({
      data: { name: 'Cancel Customer', email: 'cancel-customer@example.com' },
    });
    product = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'CANCEL-P1',
        name: 'Cancel Product',
        price: '89.90',
        stock: 10,
      },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createOrder(quantity: number): Promise<string> {
    const response = await request(app)
      .post('/api/v1/orders')
      .set(authHeader(staffToken))
      .send({ customerId: customer.id, items: [{ productId: product.id, quantity }] });
    expect(response.status).toBe(201);
    return (response.body as OrderBody).data.id;
  }

  function confirm(orderId: string) {
    return request(app).post(`/api/v1/orders/${orderId}/confirm`).set(authHeader(adminToken));
  }

  function complete(orderId: string) {
    return request(app).post(`/api/v1/orders/${orderId}/complete`).set(authHeader(adminToken));
  }

  function cancel(orderId: string, token = adminToken) {
    return request(app).post(`/api/v1/orders/${orderId}/cancel`).set(authHeader(token));
  }

  it('cancels a PENDING order without touching stock', async () => {
    const orderId = await createOrder(2);

    const response = await cancel(orderId);

    expect(response.status).toBe(200);
    expect((response.body as OrderBody).data).toMatchObject({ id: orderId, status: 'CANCELLED' });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 10 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);
    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'CANCELLED' });
  });

  it('AC-020: cancelling a CONFIRMED order returns stock once with ORDER_RETURN', async () => {
    const orderId = await createOrder(2);
    await confirm(orderId);

    const response = await cancel(orderId);

    expect(response.status).toBe(200);
    expect((response.body as OrderBody).data).toMatchObject({ id: orderId, status: 'CANCELLED' });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 10 });

    const movements = await getPrisma().inventoryMovement.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
    expect(movements).toHaveLength(2);
    expect(movements.find((movement) => movement.type === 'ORDER_OUT')).toMatchObject({
      quantity: 2,
      stockBefore: 10,
      stockAfter: 8,
    });
    expect(movements.find((movement) => movement.type === 'ORDER_RETURN')).toMatchObject({
      quantity: 2,
      stockBefore: 8,
      stockAfter: 10,
      userId: admin.id,
      orderId,
    });

    const repeated = await cancel(orderId);
    expect(repeated.status).toBe(422);
    expect((repeated.body as ErrorBody).error).toMatchObject({
      code: 'INVALID_ORDER_TRANSITION',
      message: 'Order cannot be cancelled from its current status',
    });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 10 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(2);
  });

  it('AC-021: rejects cancellation of COMPLETED orders', async () => {
    const orderId = await createOrder(1);
    await confirm(orderId);
    await complete(orderId);

    const response = await cancel(orderId);

    expect(response.status).toBe(422);
    expect((response.body as ErrorBody).error).toMatchObject({
      code: 'INVALID_ORDER_TRANSITION',
      message: 'Order cannot be cancelled from its current status',
    });
    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'COMPLETED' });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 9 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(1);
  });

  it('restricts cancellation to ADMIN and validates ids', async () => {
    const orderId = await createOrder(1);

    const staffAttempt = await cancel(orderId, staffToken);
    expect(staffAttempt.status).toBe(403);
    expect((staffAttempt.body as ErrorBody).error.code).toBe('FORBIDDEN');

    const anonymous = await request(app).post(`/api/v1/orders/${orderId}/cancel`);
    expect(anonymous.status).toBe(401);

    const missing = await cancel(randomUUID());
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await cancel('not-a-uuid');
    expect(invalidId.status).toBe(400);
    expect((invalidId.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('returns stock exactly once under concurrent cancellation attempts', async () => {
    const orderId = await createOrder(2);
    await confirm(orderId);

    const responses = await Promise.all([cancel(orderId), cancel(orderId)]);

    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 422]);

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 10 });
    const movements = await getPrisma().inventoryMovement.findMany({ where: { orderId } });
    expect(movements).toHaveLength(2);
    expect(movements.filter((movement) => movement.type === 'ORDER_RETURN')).toHaveLength(1);
  });
});
