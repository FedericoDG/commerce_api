import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, Product, User } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface MovementData {
  id: string;
  productId: string;
  userId: string;
  orderId: string | null;
  type: string;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  reason: string | null;
  createdAt: string;
}

interface MovementBody {
  success: boolean;
  data: MovementData;
}

describe('manual inventory movements', () => {
  const app = createApp();
  let staff: User;
  let staffToken: string;
  let admin: User;
  let adminToken: string;
  let category: Category;
  let product: Product;
  let emptyProduct: Product;

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-movements@example.com' });
    staff = await createTestUser({ role: 'STAFF', email: 'staff-movements@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);
    category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    product = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'MOVE-STOCK',
        name: 'Stocked Product',
        price: '30.00',
        stock: 5,
      },
    });
    emptyProduct = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'MOVE-EMPTY',
        name: 'Empty Product',
        price: '15.00',
        stock: 0,
      },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  function sendMovement(token: string, payload: Record<string, unknown>) {
    return request(app).post('/api/v1/inventory/movements').set(authHeader(token)).send(payload);
  }

  it('AC-011/AC-013: ENTRY and EXIT update stock and history together', async () => {
    const entry = await sendMovement(staffToken, {
      productId: emptyProduct.id,
      type: 'ENTRY',
      quantity: 20,
      reason: 'Initial stock',
    });
    const entryBody = entry.body as MovementBody;

    expect(entry.status).toBe(201);
    expect(entryBody.data).toMatchObject({
      productId: emptyProduct.id,
      userId: staff.id,
      orderId: null,
      type: 'ENTRY',
      quantity: 20,
      stockBefore: 0,
      stockAfter: 20,
      reason: 'Initial stock',
    });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: emptyProduct.id } }),
    ).resolves.toMatchObject({ stock: 20 });

    const exit = await sendMovement(adminToken, {
      productId: emptyProduct.id,
      type: 'EXIT',
      quantity: 5,
      reason: 'Damaged units',
    });
    const exitBody = exit.body as MovementBody;

    expect(exit.status).toBe(201);
    expect(exitBody.data).toMatchObject({
      productId: emptyProduct.id,
      userId: admin.id,
      type: 'EXIT',
      quantity: 5,
      stockBefore: 20,
      stockAfter: 15,
      reason: 'Damaged units',
    });

    const stored = await getPrisma().product.findUniqueOrThrow({
      where: { id: emptyProduct.id },
    });
    expect(stored.stock).toBe(15);

    const movements = await getPrisma().inventoryMovement.findMany({
      where: { productId: emptyProduct.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(movements).toHaveLength(2);
    expect(
      movements.map((movement) => [movement.type, movement.stockBefore, movement.stockAfter]),
    ).toEqual([
      ['ENTRY', 0, 20],
      ['EXIT', 20, 15],
    ]);
  });

  it('AC-012: rejects EXIT above available stock without partial changes', async () => {
    const response = await sendMovement(staffToken, {
      productId: product.id,
      type: 'EXIT',
      quantity: 6,
      reason: 'Too many units',
    });

    expect(response.status).toBe(422);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'INSUFFICIENT_STOCK',
        message: 'Insufficient stock for product',
        details: { productId: product.id, available: 5, requested: 6 },
      },
    });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 5 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);
  });

  it('rejects order movement types, invalid payloads, missing products and anonymous callers', async () => {
    const invalidPayloads: Record<string, unknown>[] = [
      { productId: product.id, type: 'ORDER_OUT', quantity: 1, reason: 'Order' },
      { productId: product.id, type: 'ORDER_RETURN', quantity: 1, reason: 'Return' },
      { productId: product.id, type: 'ENTRY', quantity: 1 },
      { productId: product.id, type: 'ENTRY', quantity: 1, reason: '   ' },
      { productId: product.id, type: 'ENTRY', quantity: 0, reason: 'Zero' },
      { productId: product.id, type: 'ENTRY', quantity: -2, reason: 'Negative' },
      { productId: product.id, type: 'ENTRY', quantity: 1.5, reason: 'Fraction' },
      { productId: product.id, type: 'ENTRY', quantity: 1, reason: 'Ok', extra: true },
    ];

    for (const payload of invalidPayloads) {
      const response = await sendMovement(adminToken, payload);
      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    }

    const missingProduct = await sendMovement(staffToken, {
      productId: randomUUID(),
      type: 'ENTRY',
      quantity: 1,
      reason: 'Missing product',
    });
    expect(missingProduct.status).toBe(404);
    expect((missingProduct.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await sendMovement(staffToken, {
      productId: 'not-a-uuid',
      type: 'ENTRY',
      quantity: 1,
      reason: 'Bad id',
    });
    expect(invalidId.status).toBe(400);

    const anonymous = await request(app).post('/api/v1/inventory/movements').send({
      productId: product.id,
      type: 'ENTRY',
      quantity: 1,
      reason: 'No auth',
    });
    expect(anonymous.status).toBe(401);

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ stock: 5 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);
  });

  it('protects EXIT movements against concurrent over-consumption', async () => {
    const payload = {
      productId: product.id,
      type: 'EXIT',
      quantity: 3,
      reason: 'Concurrent exit',
    };

    const responses = await Promise.all([
      sendMovement(staffToken, payload),
      sendMovement(adminToken, payload),
    ]);

    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 422]);

    const failure = responses.find((response) => response.status === 422);
    expect((failure?.body as ErrorBody | undefined)?.error.code).toBe('INSUFFICIENT_STOCK');

    const stored = await getPrisma().product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.stock).toBe(2);

    const movements = await getPrisma().inventoryMovement.findMany({
      where: { productId: product.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      type: 'EXIT',
      quantity: 3,
      stockBefore: 5,
      stockAfter: 2,
    });
  });
});
