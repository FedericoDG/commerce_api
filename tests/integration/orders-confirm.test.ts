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
  total: string;
  items: Array<{ id: string; productId: string; quantity: number }>;
}

interface OrderBody {
  success: boolean;
  data: OrderData;
}

describe('order confirmation', () => {
  const app = createApp();
  let admin: User;
  let adminToken: string;
  let staff: User;
  let staffToken: string;
  let customer: Customer;
  let keyboard: Product;
  let mouse: Product;
  let limited: Product;

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-confirm@example.com' });
    staff = await createTestUser({ role: 'STAFF', email: 'staff-confirm@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);

    const category: Category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    customer = await getPrisma().customer.create({
      data: { name: 'Confirm Customer', email: 'confirm-customer@example.com' },
    });
    keyboard = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'CONFIRM-KEYBOARD',
        name: 'Confirm Keyboard',
        price: '89.90',
        stock: 10,
      },
    });
    mouse = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'CONFIRM-MOUSE',
        name: 'Confirm Mouse',
        price: '20.50',
        stock: 5,
      },
    });
    limited = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'CONFIRM-LIMITED',
        name: 'Limited Product',
        price: '10.00',
        stock: 5,
      },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createOrder(
    items: Array<{ productId: string; quantity: number }>,
  ): Promise<string> {
    const response = await request(app)
      .post('/api/v1/orders')
      .set(authHeader(staffToken))
      .send({ customerId: customer.id, items });
    expect(response.status).toBe(201);
    return (response.body as OrderBody).data.id;
  }

  function confirmOrder(orderId: string, token: string) {
    return request(app).post(`/api/v1/orders/${orderId}/confirm`).set(authHeader(token));
  }

  it('AC-017: confirms an order, deducts all stock and creates ORDER_OUT movements', async () => {
    const orderId = await createOrder([
      { productId: keyboard.id, quantity: 2 },
      { productId: mouse.id, quantity: 1 },
    ]);

    const response = await confirmOrder(orderId, adminToken);
    const body = response.body as OrderBody;

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({ id: orderId, status: 'CONFIRMED' });

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: keyboard.id } }),
    ).resolves.toMatchObject({ stock: 8 });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: mouse.id } }),
    ).resolves.toMatchObject({ stock: 4 });

    const movements = await getPrisma().inventoryMovement.findMany({
      where: { orderId },
    });
    expect(movements).toHaveLength(2);
    expect(movements.find((movement) => movement.productId === keyboard.id)).toMatchObject({
      type: 'ORDER_OUT',
      userId: admin.id,
      orderId,
      quantity: 2,
      stockBefore: 10,
      stockAfter: 8,
    });
    expect(movements.find((movement) => movement.productId === mouse.id)).toMatchObject({
      type: 'ORDER_OUT',
      userId: admin.id,
      orderId,
      quantity: 1,
      stockBefore: 5,
      stockAfter: 4,
    });
  });

  it('AC-010: rejects confirmation when a product is inactive', async () => {
    const orderId = await createOrder([{ productId: keyboard.id, quantity: 1 }]);
    await getPrisma().product.update({ where: { id: keyboard.id }, data: { isActive: false } });

    const response = await confirmOrder(orderId, adminToken);

    expect(response.status).toBe(422);
    expect((response.body as ErrorBody).error).toMatchObject({
      code: 'PRODUCT_INACTIVE',
      message: 'Product is not active',
    });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: keyboard.id } }),
    ).resolves.toMatchObject({ stock: 10 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);
    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('AC-018: rejects insufficient stock without partial deductions', async () => {
    const orderId = await createOrder([
      { productId: keyboard.id, quantity: 2 },
      { productId: mouse.id, quantity: 6 },
    ]);

    const response = await confirmOrder(orderId, adminToken);

    expect(response.status).toBe(422);
    expect((response.body as ErrorBody).error).toEqual({
      code: 'INSUFFICIENT_STOCK',
      message: 'Insufficient stock for product',
      details: { productId: mouse.id, available: 5, requested: 6 },
    });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: keyboard.id } }),
    ).resolves.toMatchObject({ stock: 10 });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: mouse.id } }),
    ).resolves.toMatchObject({ stock: 5 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);
    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('AC-019: rejects duplicate confirmation without deducting stock twice', async () => {
    const orderId = await createOrder([{ productId: keyboard.id, quantity: 1 }]);

    const first = await confirmOrder(orderId, adminToken);
    const second = await confirmOrder(orderId, adminToken);

    expect(first.status).toBe(200);
    expect(second.status).toBe(422);
    expect((second.body as ErrorBody).error).toMatchObject({
      code: 'INVALID_ORDER_TRANSITION',
      message: 'Order cannot be confirmed from its current status',
    });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: keyboard.id } }),
    ).resolves.toMatchObject({ stock: 9 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(1);
  });

  it('restricts confirmation to ADMIN and validates ids', async () => {
    const orderId = await createOrder([{ productId: keyboard.id, quantity: 1 }]);

    const staffAttempt = await confirmOrder(orderId, staffToken);
    expect(staffAttempt.status).toBe(403);
    expect((staffAttempt.body as ErrorBody).error.code).toBe('FORBIDDEN');

    const anonymous = await request(app).post(`/api/v1/orders/${orderId}/confirm`);
    expect(anonymous.status).toBe(401);

    const missing = await confirmOrder(randomUUID(), adminToken);
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await confirmOrder('not-a-uuid', adminToken);
    expect(invalidId.status).toBe(400);
    expect((invalidId.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'PENDING' });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: keyboard.id } }),
    ).resolves.toMatchObject({ stock: 10 });
  });

  it('AC-022: two concurrent confirmations never produce negative stock or partial effects', async () => {
    const firstOrderId = await createOrder([{ productId: limited.id, quantity: 3 }]);
    const secondOrderId = await createOrder([{ productId: limited.id, quantity: 3 }]);

    const responses = await Promise.all([
      confirmOrder(firstOrderId, adminToken),
      confirmOrder(secondOrderId, adminToken),
    ]);

    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 422]);

    const failed = responses.find((response) => response.status === 422);
    expect((failed?.body as ErrorBody | undefined)?.error.code).toBe('INSUFFICIENT_STOCK');

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: limited.id } }),
    ).resolves.toMatchObject({ stock: 2 });

    const orders = await getPrisma().order.findMany({
      where: { id: { in: [firstOrderId, secondOrderId] } },
      select: { id: true, status: true },
    });
    const statusesInDb = orders.map((order) => order.status).sort();
    expect(statusesInDb).toEqual(['CONFIRMED', 'PENDING']);

    const movements = await getPrisma().inventoryMovement.findMany({
      where: { orderId: { in: [firstOrderId, secondOrderId] } },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ type: 'ORDER_OUT', quantity: 3 });
  });
});
