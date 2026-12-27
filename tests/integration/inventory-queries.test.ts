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
  error: { code: string; message: string };
}

interface InventoryData {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  isActive: boolean;
  categoryId: string;
  categoryName: string;
}

interface InventoryBody {
  success: boolean;
  data: InventoryData;
}

interface InventoryListBody {
  success: boolean;
  data: InventoryData[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('inventory queries', () => {
  const app = createApp();
  let admin: User;
  let staff: User;
  let staffToken: string;
  let adminToken: string;
  let category: Category;
  let keyboard: Product;
  let mouse: Product;

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-inventory@example.com' });
    staff = await createTestUser({ role: 'STAFF', email: 'staff-inventory@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);
    category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    keyboard = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'INV-KEYBOARD',
        name: 'Inventory Keyboard',
        price: '89.90',
        stock: 5,
      },
    });
    mouse = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'INV-MOUSE',
        name: 'Inventory Mouse',
        price: '20.50',
        stock: 0,
        isActive: false,
      },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('lists inventory with pagination for ADMIN and STAFF', async () => {
    const response = await request(app).get('/api/v1/inventory').set(authHeader(staffToken));
    const body = response.body as InventoryListBody;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(2);
    expect(body.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });

    const keyboardItem = body.data.find((item) => item.productId === keyboard.id);
    expect(keyboardItem).toEqual({
      productId: keyboard.id,
      sku: 'INV-KEYBOARD',
      name: 'Inventory Keyboard',
      stock: 5,
      isActive: true,
      categoryId: category.id,
      categoryName: 'Electronics',
    });

    const secondPage = await request(app)
      .get('/api/v1/inventory')
      .query({ page: '2', limit: '1' })
      .set(authHeader(adminToken));
    expect((secondPage.body as InventoryListBody).meta).toEqual({
      page: 2,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
  });

  it('returns product stock detail including inactive products', async () => {
    const keyboardDetail = await request(app)
      .get(`/api/v1/inventory/${keyboard.id}`)
      .set(authHeader(staffToken));
    expect(keyboardDetail.status).toBe(200);
    expect((keyboardDetail.body as InventoryBody).data).toMatchObject({
      productId: keyboard.id,
      sku: 'INV-KEYBOARD',
      stock: 5,
      isActive: true,
    });

    const mouseDetail = await request(app)
      .get(`/api/v1/inventory/${mouse.id}`)
      .set(authHeader(adminToken));
    expect(mouseDetail.status).toBe(200);
    expect((mouseDetail.body as InventoryBody).data).toMatchObject({
      productId: mouse.id,
      stock: 0,
      isActive: false,
    });
  });

  it('returns 404 for missing products, 400 for invalid ids and 401 for anonymous callers', async () => {
    const missing = await request(app)
      .get(`/api/v1/inventory/${randomUUID()}`)
      .set(authHeader(staffToken));
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalid = await request(app)
      .get('/api/v1/inventory/not-a-uuid')
      .set(authHeader(staffToken));
    expect(invalid.status).toBe(400);
    expect((invalid.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const anonymousList = await request(app).get('/api/v1/inventory');
    const anonymousDetail = await request(app).get(`/api/v1/inventory/${keyboard.id}`);
    expect(anonymousList.status).toBe(401);
    expect(anonymousDetail.status).toBe(401);
  });
});
