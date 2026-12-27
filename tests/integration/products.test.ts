import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface ProductData {
  id: string;
  categoryId: string;
  sku: string;
  name: string;
  description: string | null;
  price: string;
  stock: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ProductBody {
  success: boolean;
  data: ProductData;
}

interface ProductListBody {
  success: boolean;
  data: ProductData[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('products module', () => {
  const app = createApp();
  let adminToken: string;
  let staffToken: string;
  let electronics: Category;
  let books: Category;
  let archived: Category;

  beforeEach(async () => {
    await resetDatabase();
    const admin = await createTestUser({ role: 'ADMIN', email: 'admin-products@example.com' });
    const staff = await createTestUser({ role: 'STAFF', email: 'staff-products@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);

    electronics = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    books = await getPrisma().category.create({
      data: { name: 'Books', normalizedName: 'books' },
    });
    archived = await getPrisma().category.create({
      data: { name: 'Archived', normalizedName: 'archived', isActive: false },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createProduct(token: string, overrides: Partial<Record<string, unknown>> = {}) {
    return request(app)
      .post('/api/v1/products')
      .set(authHeader(token))
      .send({
        sku: 'KEYBOARD-001',
        name: 'Mechanical Keyboard',
        description: 'Mechanical keyboard',
        categoryId: electronics.id,
        price: '89.90',
        ...overrides,
      });
  }

  it('AC-007/AC-008: STAFF cannot create products and ADMIN creates with stock zero and normalized SKU', async () => {
    const staffAttempt = await createProduct(staffToken);
    expect(staffAttempt.status).toBe(403);
    expect((staffAttempt.body as ErrorBody).error.code).toBe('FORBIDDEN');

    const created = await createProduct(adminToken, {
      sku: '  keyboard-001 ',
      name: 'Mechanical Keyboard',
      price: '89.90',
    });
    const body = created.body as ProductBody;

    expect(created.status).toBe(201);
    expect(body.data).toMatchObject({
      sku: 'KEYBOARD-001',
      name: 'Mechanical Keyboard',
      description: 'Mechanical keyboard',
      categoryId: electronics.id,
      price: '89.90',
      stock: 0,
      isActive: true,
    });

    const stored = await getPrisma().product.findUniqueOrThrow({ where: { id: body.data.id } });
    expect(stored.sku).toBe('KEYBOARD-001');
    expect(stored.stock).toBe(0);
  });

  it('rejects stock in payloads, invalid fields and inactive or missing categories', async () => {
    const withStock = await createProduct(adminToken, { stock: 10 });
    expect(withStock.status).toBe(400);
    expect((withStock.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    await expect(getPrisma().product.count()).resolves.toBe(0);

    const invalidPayloads = [
      { price: '0' },
      { price: '-5' },
      { price: '10.999' },
      { price: 'abc' },
      { sku: 'ab' },
      { name: 'a' },
      { description: 'a'.repeat(2001) },
      { unexpectedField: true },
    ];
    for (const overrides of invalidPayloads) {
      const response = await createProduct(adminToken, overrides);
      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    }

    const missingCategory = await createProduct(adminToken, { categoryId: randomUUID() });
    expect(missingCategory.status).toBe(400);
    expect((missingCategory.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const inactiveCategory = await createProduct(adminToken, { categoryId: archived.id });
    expect(inactiveCategory.status).toBe(422);
    expect((inactiveCategory.body as ErrorBody).error).toMatchObject({
      code: 'CATEGORY_INACTIVE',
      message: 'Category is not active',
    });
    await expect(getPrisma().product.count()).resolves.toBe(0);
  });

  it('AC-009: rejects duplicate SKUs regardless of case and whitespace', async () => {
    const first = await createProduct(adminToken, { sku: 'MOUSE-001' });
    expect(first.status).toBe(201);

    const duplicate = await createProduct(adminToken, { sku: '  mouse-001  ' });
    expect(duplicate.status).toBe(409);
    expect((duplicate.body as ErrorBody).error.code).toBe('CONFLICT');
    await expect(getPrisma().product.count()).resolves.toBe(1);

    const other = await createProduct(adminToken, { sku: 'MOUSE-002' });
    const otherId = (other.body as ProductBody).data.id;
    const renameDuplicate = await request(app)
      .patch(`/api/v1/products/${otherId}`)
      .set(authHeader(adminToken))
      .send({ sku: 'mouse-001' });
    expect(renameDuplicate.status).toBe(409);
  });

  it('lists products with search, filters, pagination and whitelisted sorting', async () => {
    const alpha = await createProduct(adminToken, {
      sku: 'KB-100',
      name: 'Alpha Keyboard',
      price: '100.00',
      categoryId: electronics.id,
    });
    const alphaId = (alpha.body as ProductBody).data.id;
    const beta = await createProduct(adminToken, {
      sku: 'MS-200',
      name: 'Beta Mouse',
      price: '20.50',
      categoryId: electronics.id,
    });
    const betaId = (beta.body as ProductBody).data.id;
    await request(app)
      .patch(`/api/v1/products/${betaId}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    await createProduct(adminToken, {
      sku: 'KB-300',
      name: 'Gamma Keyboard',
      price: '50.00',
      categoryId: books.id,
    });

    const search = await request(app)
      .get('/api/v1/products')
      .query({ search: 'keyboard', sortBy: 'price', sortOrder: 'asc' })
      .set(authHeader(staffToken));
    const searchBody = search.body as ProductListBody;
    expect(search.status).toBe(200);
    expect(searchBody.data.map((product) => product.name)).toEqual([
      'Gamma Keyboard',
      'Alpha Keyboard',
    ]);

    const byCategory = await request(app)
      .get('/api/v1/products')
      .query({ categoryId: electronics.id })
      .set(authHeader(staffToken));
    expect((byCategory.body as ProductListBody).data).toHaveLength(2);

    const inactiveOnly = await request(app)
      .get('/api/v1/products')
      .query({ isActive: 'false' })
      .set(authHeader(staffToken));
    const inactiveBody = inactiveOnly.body as ProductListBody;
    expect(inactiveBody.data.map((product) => product.id)).toEqual([betaId]);

    const pageOne = await request(app)
      .get('/api/v1/products')
      .query({ page: '1', limit: '2' })
      .set(authHeader(staffToken));
    const pageOneBody = pageOne.body as ProductListBody;
    expect(pageOneBody.data).toHaveLength(2);
    expect(pageOneBody.meta).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const disallowedSort = await request(app)
      .get('/api/v1/products')
      .query({ sortBy: 'stock' })
      .set(authHeader(staffToken));
    expect(disallowedSort.status).toBe(400);

    const overLimit = await request(app)
      .get('/api/v1/products')
      .query({ limit: '101' })
      .set(authHeader(staffToken));
    expect(overLimit.status).toBe(400);

    const invalidActive = await request(app)
      .get('/api/v1/products')
      .query({ isActive: 'maybe' })
      .set(authHeader(staffToken));
    expect(invalidActive.status).toBe(400);

    const detail = await request(app)
      .get(`/api/v1/products/${alphaId}`)
      .set(authHeader(staffToken));
    expect(detail.status).toBe(200);
    expect((detail.body as ProductBody).data.name).toBe('Alpha Keyboard');

    const missing = await request(app)
      .get(`/api/v1/products/${randomUUID()}`)
      .set(authHeader(staffToken));
    expect(missing.status).toBe(404);

    const invalidId = await request(app)
      .get('/api/v1/products/not-a-uuid')
      .set(authHeader(staffToken));
    expect(invalidId.status).toBe(400);
  });

  it('updates products with validation and enforces permissions', async () => {
    const created = await createProduct(adminToken, { sku: 'UPDATE-001' });
    const productId = (created.body as ProductBody).data.id;

    const staffUpdate = await request(app)
      .patch(`/api/v1/products/${productId}`)
      .set(authHeader(staffToken))
      .send({ name: 'Changed' });
    expect(staffUpdate.status).toBe(403);

    const updated = await request(app)
      .patch(`/api/v1/products/${productId}`)
      .set(authHeader(adminToken))
      .send({
        sku: 'update-777',
        name: 'Updated Keyboard',
        description: null,
        price: '99.90',
        categoryId: books.id,
      });
    expect(updated.status).toBe(200);
    expect((updated.body as ProductBody).data).toMatchObject({
      sku: 'UPDATE-777',
      name: 'Updated Keyboard',
      description: null,
      price: '99.90',
      categoryId: books.id,
    });

    const withStock = await request(app)
      .patch(`/api/v1/products/${productId}`)
      .set(authHeader(adminToken))
      .send({ stock: 50 });
    expect(withStock.status).toBe(400);

    const archivedCategory = await request(app)
      .patch(`/api/v1/products/${productId}`)
      .set(authHeader(adminToken))
      .send({ categoryId: archived.id });
    expect(archivedCategory.status).toBe(422);
    expect((archivedCategory.body as ErrorBody).error.code).toBe('CATEGORY_INACTIVE');

    const emptyBody = await request(app)
      .patch(`/api/v1/products/${productId}`)
      .set(authHeader(adminToken))
      .send({});
    expect(emptyBody.status).toBe(400);

    const missing = await request(app)
      .patch(`/api/v1/products/${randomUUID()}`)
      .set(authHeader(adminToken))
      .send({ name: 'Missing Product' });
    expect(missing.status).toBe(404);
  });

  it('deactivates and reactivates products without exposing physical deletion', async () => {
    const created = await createProduct(adminToken, { sku: 'STATUS-001' });
    const productId = (created.body as ProductBody).data.id;

    const deactivated = await request(app)
      .patch(`/api/v1/products/${productId}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect((deactivated.body as ProductBody).data.isActive).toBe(false);

    const detail = await request(app)
      .get(`/api/v1/products/${productId}`)
      .set(authHeader(staffToken));
    expect((detail.body as ProductBody).data.isActive).toBe(false);

    const reactivated = await request(app)
      .patch(`/api/v1/products/${productId}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: true });
    expect(reactivated.status).toBe(200);
    expect((reactivated.body as ProductBody).data.isActive).toBe(true);

    const anonymous = await request(app).get('/api/v1/products');
    expect(anonymous.status).toBe(401);

    const deletion = await request(app)
      .delete(`/api/v1/products/${productId}`)
      .set(authHeader(adminToken));
    expect(deletion.status).toBe(404);
    await expect(
      getPrisma().product.findUnique({ where: { id: productId } }),
    ).resolves.not.toBeNull();
  });
});
