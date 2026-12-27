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

describe('order completion', () => {
  const app = createApp();
  let adminToken: string;
  let staffToken: string;
  let customer: Customer;
  let product: Product;

  beforeEach(async () => {
    await resetDatabase();
    const admin: User = await createTestUser({
      role: 'ADMIN',
      email: 'admin-complete@example.com',
    });
    const staff: User = await createTestUser({
      role: 'STAFF',
      email: 'staff-complete@example.com',
    });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);

    const category: Category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    customer = await getPrisma().customer.create({
      data: { name: 'Complete Customer', email: 'complete-customer@example.com' },
    });
    product = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'COMPLETE-P1',
        name: 'Complete Product',
        price: '89.90',
        stock: 10,
      },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createOrder(): Promise<string> {
    const response = await request(app)
      .post('/api/v1/orders')
      .set(authHeader(staffToken))
      .send({ customerId: customer.id, items: [{ productId: product.id, quantity: 1 }] });
    expect(response.status).toBe(201);
    return (response.body as OrderBody).data.id;
  }

  function confirm(orderId: string) {
    return request(app).post(`/api/v1/orders/${orderId}/confirm`).set(authHeader(adminToken));
  }

  function complete(orderId: string, token: string) {
    return request(app).post(`/api/v1/orders/${orderId}/complete`).set(authHeader(token));
  }

  it('completes a confirmed order without changing stock', async () => {
    const orderId = await createOrder();
    await confirm(orderId);

    const response = await complete(orderId, adminToken);

    expect(response.status).toBe(200);
    expect((response.body as OrderBody).data).toMatchObject({ id: orderId, status: 'COMPLETED' });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 9 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(1);
    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'COMPLETED' });
  });

  it('rejects completion from PENDING, COMPLETED or CANCELLED states', async () => {
    const pendingOrderId = await createOrder();
    const pendingResponse = await complete(pendingOrderId, adminToken);
    expect(pendingResponse.status).toBe(422);
    expect((pendingResponse.body as ErrorBody).error).toMatchObject({
      code: 'INVALID_ORDER_TRANSITION',
      message: 'Order cannot be completed from its current status',
    });

    const completedOrderId = await createOrder();
    await confirm(completedOrderId);
    await complete(completedOrderId, adminToken);
    const repeatedResponse = await complete(completedOrderId, adminToken);
    expect(repeatedResponse.status).toBe(422);

    const cancelledOrderId = await createOrder();
    await getPrisma().order.update({
      where: { id: cancelledOrderId },
      data: { status: 'CANCELLED' },
    });
    const cancelledResponse = await complete(cancelledOrderId, adminToken);
    expect(cancelledResponse.status).toBe(422);

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 9 });
  });

  it('restricts completion to ADMIN and validates ids', async () => {
    const orderId = await createOrder();
    await confirm(orderId);

    const staffAttempt = await complete(orderId, staffToken);
    expect(staffAttempt.status).toBe(403);
    expect((staffAttempt.body as ErrorBody).error.code).toBe('FORBIDDEN');

    const anonymous = await request(app).post(`/api/v1/orders/${orderId}/complete`);
    expect(anonymous.status).toBe(401);

    const missing = await complete(randomUUID(), adminToken);
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await complete('not-a-uuid', adminToken);
    expect(invalidId.status).toBe(400);
    expect((invalidId.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'CONFIRMED' });
  });
});
