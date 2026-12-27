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
  customerId: string;
  userId: string;
  status: string;
  total: string;
  currency: string;
  items: Array<{ id: string; productId: string; quantity: number; subtotal: string }>;
}

interface OrderBody {
  success: boolean;
  data: OrderData;
}

interface OrderListBody {
  success: boolean;
  data: OrderData[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('order queries', () => {
  const app = createApp();
  let adminToken: string;
  let staffToken: string;
  let firstCustomer: Customer;
  let secondCustomer: Customer;
  let product: Product;
  let orderIds: { pending: string; confirmed: string; cancelled: string };

  beforeEach(async () => {
    await resetDatabase();
    const admin: User = await createTestUser({
      role: 'ADMIN',
      email: 'admin-order-query@example.com',
    });
    const staff: User = await createTestUser({
      role: 'STAFF',
      email: 'staff-order-query@example.com',
    });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);

    const category: Category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    firstCustomer = await getPrisma().customer.create({
      data: { name: 'First Customer', email: 'first-order@example.com' },
    });
    secondCustomer = await getPrisma().customer.create({
      data: { name: 'Second Customer', email: 'second-order@example.com' },
    });
    product = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'QUERY-ORDER-P1',
        name: 'Query Product',
        price: '89.90',
        stock: 10,
      },
    });

    async function createOrder(customerId: string, quantity: number): Promise<string> {
      const response = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ customerId, items: [{ productId: product.id, quantity }] });
      expect(response.status).toBe(201);
      return (response.body as OrderBody).data.id;
    }

    const pendingId = await createOrder(firstCustomer.id, 1);
    const confirmedId = await createOrder(firstCustomer.id, 2);
    const cancelledId = await createOrder(secondCustomer.id, 1);
    orderIds = { pending: pendingId, confirmed: confirmedId, cancelled: cancelledId };

    await getPrisma().order.update({
      where: { id: pendingId },
      data: { status: 'PENDING', createdAt: new Date('2026-01-01T10:00:00.000Z') },
    });
    await getPrisma().order.update({
      where: { id: confirmedId },
      data: { status: 'CONFIRMED', createdAt: new Date('2026-01-02T10:00:00.000Z') },
    });
    await getPrisma().order.update({
      where: { id: cancelledId },
      data: { status: 'CANCELLED', createdAt: new Date('2026-01-03T10:00:00.000Z') },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('lists orders with pagination and returns order detail for ADMIN and STAFF', async () => {
    const list = await request(app).get('/api/v1/orders').set(authHeader(staffToken));
    const listBody = list.body as OrderListBody;

    expect(list.status).toBe(200);
    expect(listBody.success).toBe(true);
    expect(listBody.meta).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
    expect(listBody.data.map((order) => order.id)).toEqual([
      orderIds.cancelled,
      orderIds.confirmed,
      orderIds.pending,
    ]);
    expect(listBody.data[0]?.items).toHaveLength(1);

    const adminList = await request(app).get('/api/v1/orders').set(authHeader(adminToken));
    expect(adminList.status).toBe(200);

    const detail = await request(app)
      .get(`/api/v1/orders/${orderIds.pending}`)
      .set(authHeader(staffToken));
    expect(detail.status).toBe(200);
    expect((detail.body as OrderBody).data).toMatchObject({
      id: orderIds.pending,
      customerId: firstCustomer.id,
      status: 'PENDING',
      total: '89.90',
    });
    expect((detail.body as OrderBody).data.items).toHaveLength(1);

    const anonymousList = await request(app).get('/api/v1/orders');
    const anonymousDetail = await request(app).get(`/api/v1/orders/${orderIds.pending}`);
    expect(anonymousList.status).toBe(401);
    expect(anonymousDetail.status).toBe(401);

    const missing = await request(app)
      .get(`/api/v1/orders/${randomUUID()}`)
      .set(authHeader(staffToken));
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await request(app)
      .get('/api/v1/orders/not-a-uuid')
      .set(authHeader(staffToken));
    expect(invalidId.status).toBe(400);
    expect((invalidId.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('filters orders by status, customer and date range with pagination and sortOrder', async () => {
    const byStatus = await request(app)
      .get('/api/v1/orders')
      .query({ status: 'CONFIRMED' })
      .set(authHeader(staffToken));
    expect((byStatus.body as OrderListBody).data.map((order) => order.id)).toEqual([
      orderIds.confirmed,
    ]);

    const byCustomer = await request(app)
      .get('/api/v1/orders')
      .query({ customerId: secondCustomer.id })
      .set(authHeader(staffToken));
    expect((byCustomer.body as OrderListBody).data.map((order) => order.id)).toEqual([
      orderIds.cancelled,
    ]);

    const byDateRange = await request(app)
      .get('/api/v1/orders')
      .query({
        from: '2026-01-02T00:00:00.000Z',
        to: '2026-01-03T23:59:59.999Z',
      })
      .set(authHeader(staffToken));
    expect((byDateRange.body as OrderListBody).data.map((order) => order.id)).toEqual([
      orderIds.cancelled,
      orderIds.confirmed,
    ]);

    const combined = await request(app)
      .get('/api/v1/orders')
      .query({ status: 'CONFIRMED', customerId: firstCustomer.id })
      .set(authHeader(staffToken));
    expect((combined.body as OrderListBody).data.map((order) => order.id)).toEqual([
      orderIds.confirmed,
    ]);

    const ascending = await request(app)
      .get('/api/v1/orders')
      .query({ sortOrder: 'asc' })
      .set(authHeader(staffToken));
    expect((ascending.body as OrderListBody).data.map((order) => order.id)).toEqual([
      orderIds.pending,
      orderIds.confirmed,
      orderIds.cancelled,
    ]);

    const pageOne = await request(app)
      .get('/api/v1/orders')
      .query({ page: '1', limit: '2' })
      .set(authHeader(staffToken));
    const pageOneBody = pageOne.body as OrderListBody;
    expect(pageOneBody.data).toHaveLength(2);
    expect(pageOneBody.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const pageTwo = await request(app)
      .get('/api/v1/orders')
      .query({ page: '2', limit: '2' })
      .set(authHeader(staffToken));
    expect((pageTwo.body as OrderListBody).data).toHaveLength(1);

    const invalidQueries = [
      { status: 'UNKNOWN' },
      { customerId: 'not-a-uuid' },
      { from: 'not-a-date' },
      { sortOrder: 'sideways' },
      { limit: '101' },
    ];
    for (const query of invalidQueries) {
      const response = await request(app)
        .get('/api/v1/orders')
        .query(query)
        .set(authHeader(staffToken));
      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    }
  });
});
