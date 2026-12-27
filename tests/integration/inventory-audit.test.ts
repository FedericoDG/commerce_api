import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, InventoryMovement, Product, User } from '@prisma/client';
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

interface MovementListBody {
  success: boolean;
  data: MovementData[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('inventory movement audit queries', () => {
  const app = createApp();
  let admin: User;
  let staff: User;
  let adminToken: string;
  let staffToken: string;
  let category: Category;
  let firstProduct: Product;
  let secondProduct: Product;
  let movements: InventoryMovement[];

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-audit@example.com' });
    staff = await createTestUser({ role: 'STAFF', email: 'staff-audit@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);
    category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    firstProduct = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'AUDIT-P1',
        name: 'Audit Product One',
        price: '10.00',
        stock: 5,
      },
    });
    secondProduct = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'AUDIT-P2',
        name: 'Audit Product Two',
        price: '20.00',
        stock: 5,
      },
    });

    movements = await Promise.all([
      getPrisma().inventoryMovement.create({
        data: {
          productId: firstProduct.id,
          userId: admin.id,
          type: 'ENTRY',
          quantity: 10,
          stockBefore: 0,
          stockAfter: 10,
          reason: 'Initial',
          createdAt: new Date('2026-01-01T10:00:00.000Z'),
        },
      }),
      getPrisma().inventoryMovement.create({
        data: {
          productId: firstProduct.id,
          userId: staff.id,
          type: 'EXIT',
          quantity: 4,
          stockBefore: 10,
          stockAfter: 6,
          reason: 'Damaged',
          createdAt: new Date('2026-01-02T10:00:00.000Z'),
        },
      }),
      getPrisma().inventoryMovement.create({
        data: {
          productId: secondProduct.id,
          userId: staff.id,
          type: 'ENTRY',
          quantity: 5,
          stockBefore: 0,
          stockAfter: 5,
          reason: 'Initial',
          createdAt: new Date('2026-01-03T10:00:00.000Z'),
        },
      }),
      getPrisma().inventoryMovement.create({
        data: {
          productId: firstProduct.id,
          userId: admin.id,
          type: 'ORDER_OUT',
          quantity: 1,
          stockBefore: 6,
          stockAfter: 5,
          orderId: null,
          reason: null,
          createdAt: new Date('2026-01-04T10:00:00.000Z'),
        },
      }),
    ]);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('lists movements with pagination and returns detail for ADMIN and STAFF', async () => {
    const list = await request(app).get('/api/v1/inventory/movements').set(authHeader(staffToken));
    const listBody = list.body as MovementListBody;

    expect(list.status).toBe(200);
    expect(listBody.success).toBe(true);
    expect(listBody.data).toHaveLength(4);
    expect(listBody.meta).toEqual({ page: 1, limit: 20, total: 4, totalPages: 1 });
    expect(listBody.data[0]).toMatchObject({ type: 'ORDER_OUT', productId: firstProduct.id });

    const detail = await request(app)
      .get(`/api/v1/inventory/movements/${movements[0]?.id ?? ''}`)
      .set(authHeader(staffToken));
    expect(detail.status).toBe(200);
    expect((detail.body as MovementBody).data).toMatchObject({
      id: movements[0]?.id,
      productId: firstProduct.id,
      userId: admin.id,
      type: 'ENTRY',
      quantity: 10,
      stockBefore: 0,
      stockAfter: 10,
      reason: 'Initial',
    });

    const adminList = await request(app)
      .get('/api/v1/inventory/movements')
      .set(authHeader(adminToken));
    expect(adminList.status).toBe(200);

    const anonymousList = await request(app).get('/api/v1/inventory/movements');
    const anonymousDetail = await request(app).get(
      `/api/v1/inventory/movements/${movements[0]?.id ?? ''}`,
    );
    expect(anonymousList.status).toBe(401);
    expect(anonymousDetail.status).toBe(401);

    const missing = await request(app)
      .get(`/api/v1/inventory/movements/${randomUUID()}`)
      .set(authHeader(staffToken));
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await request(app)
      .get('/api/v1/inventory/movements/not-a-uuid')
      .set(authHeader(staffToken));
    expect(invalidId.status).toBe(400);
    expect((invalidId.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('filters movements by product, type, date range and pagination', async () => {
    const byProduct = await request(app)
      .get('/api/v1/inventory/movements')
      .query({ productId: firstProduct.id })
      .set(authHeader(staffToken));
    expect((byProduct.body as MovementListBody).data).toHaveLength(3);

    const byType = await request(app)
      .get('/api/v1/inventory/movements')
      .query({ type: 'ENTRY' })
      .set(authHeader(staffToken));
    expect((byType.body as MovementListBody).data).toHaveLength(2);

    const byOrderType = await request(app)
      .get('/api/v1/inventory/movements')
      .query({ type: 'ORDER_OUT' })
      .set(authHeader(staffToken));
    expect((byOrderType.body as MovementListBody).data).toHaveLength(1);

    const dateRange = await request(app)
      .get('/api/v1/inventory/movements')
      .query({
        from: '2026-01-02T00:00:00.000Z',
        to: '2026-01-03T23:59:59.999Z',
      })
      .set(authHeader(staffToken));
    const dateBody = dateRange.body as MovementListBody;
    expect(dateBody.data.map((movement) => movement.createdAt)).toEqual([
      '2026-01-03T10:00:00.000Z',
      '2026-01-02T10:00:00.000Z',
    ]);

    const combined = await request(app)
      .get('/api/v1/inventory/movements')
      .query({ productId: firstProduct.id, type: 'ENTRY' })
      .set(authHeader(staffToken));
    expect((combined.body as MovementListBody).data).toHaveLength(1);

    const paginated = await request(app)
      .get('/api/v1/inventory/movements')
      .query({ page: '1', limit: '2' })
      .set(authHeader(staffToken));
    const paginatedBody = paginated.body as MovementListBody;
    expect(paginatedBody.data).toHaveLength(2);
    expect(paginatedBody.meta).toEqual({ page: 1, limit: 2, total: 4, totalPages: 2 });

    const invalidQueries = [
      { type: 'INVALID_TYPE' },
      { from: 'not-a-date' },
      { productId: 'not-a-uuid' },
      { limit: '101' },
    ];
    for (const query of invalidQueries) {
      const response = await request(app)
        .get('/api/v1/inventory/movements')
        .query(query)
        .set(authHeader(staffToken));
      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('restricts the userId filter to ADMIN while STAFF can still list movements', async () => {
    const adminFiltered = await request(app)
      .get('/api/v1/inventory/movements')
      .query({ userId: staff.id })
      .set(authHeader(adminToken));
    const adminBody = adminFiltered.body as MovementListBody;
    expect(adminFiltered.status).toBe(200);
    expect(adminBody.data).toHaveLength(2);
    expect(adminBody.data.every((movement) => movement.userId === staff.id)).toBe(true);

    const staffFiltered = await request(app)
      .get('/api/v1/inventory/movements')
      .query({ userId: staff.id })
      .set(authHeader(staffToken));
    expect(staffFiltered.status).toBe(403);
    expect((staffFiltered.body as ErrorBody).error.code).toBe('FORBIDDEN');

    const staffUnfiltered = await request(app)
      .get('/api/v1/inventory/movements')
      .set(authHeader(staffToken));
    expect(staffUnfiltered.status).toBe(200);
  });

  it('exposes no update or delete operations for movements', async () => {
    const target = movements[0];
    if (target === undefined) {
      throw new Error('movement fixture is missing');
    }

    const deletion = await request(app)
      .delete(`/api/v1/inventory/movements/${target.id}`)
      .set(authHeader(adminToken));
    const patch = await request(app)
      .patch(`/api/v1/inventory/movements/${target.id}`)
      .set(authHeader(adminToken))
      .send({ quantity: 999 });
    const put = await request(app)
      .put(`/api/v1/inventory/movements/${target.id}`)
      .set(authHeader(adminToken))
      .send({ quantity: 999 });

    expect(deletion.status).toBe(404);
    expect(patch.status).toBe(404);
    expect(put.status).toBe(404);

    const stored = await getPrisma().inventoryMovement.findUnique({ where: { id: target.id } });
    expect(stored).not.toBeNull();
    expect(stored).toMatchObject({
      id: target.id,
      quantity: target.quantity,
      stockBefore: target.stockBefore,
      stockAfter: target.stockAfter,
    });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(4);
  });
});
