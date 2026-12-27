import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface CategoryData {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CategoryBody {
  success: boolean;
  data: CategoryData;
}

interface CategoryListBody {
  success: boolean;
  data: CategoryData[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('categories module', () => {
  const app = createApp();
  let admin: User;
  let adminToken: string;
  let staffToken: string;

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-categories@example.com' });
    const staff = await createTestUser({ role: 'STAFF', email: 'staff-categories@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('enforces permissions: STAFF can read but not modify, ADMIN manages categories', async () => {
    const category = await getPrisma().category.create({
      data: { name: 'Perm Cat', normalizedName: 'perm cat' },
    });

    const staffCreate = await request(app)
      .post('/api/v1/categories')
      .set(authHeader(staffToken))
      .send({ name: 'Staff Cat' });
    const staffUpdate = await request(app)
      .patch(`/api/v1/categories/${category.id}`)
      .set(authHeader(staffToken))
      .send({ name: 'Changed' });
    const staffStatus = await request(app)
      .patch(`/api/v1/categories/${category.id}/status`)
      .set(authHeader(staffToken))
      .send({ isActive: false });
    const staffList = await request(app).get('/api/v1/categories').set(authHeader(staffToken));
    const staffDetail = await request(app)
      .get(`/api/v1/categories/${category.id}`)
      .set(authHeader(staffToken));
    const anonymous = await request(app).get('/api/v1/categories');

    expect(staffCreate.status).toBe(403);
    expect(staffUpdate.status).toBe(403);
    expect(staffStatus.status).toBe(403);
    expect((staffCreate.body as ErrorBody).error.code).toBe('FORBIDDEN');
    expect(staffList.status).toBe(200);
    expect(staffDetail.status).toBe(200);
    expect(anonymous.status).toBe(401);
  });

  it('creates normalized categories and enforces case-insensitive uniqueness', async () => {
    const created = await request(app)
      .post('/api/v1/categories')
      .set(authHeader(adminToken))
      .send({ name: '  Electronics  ', description: 'Devices' });
    const createdBody = created.body as CategoryBody;

    expect(created.status).toBe(201);
    expect(createdBody.data).toMatchObject({
      name: 'Electronics',
      description: 'Devices',
      isActive: true,
    });
    expect(JSON.stringify(created.body)).not.toContain('normalizedName');
    const stored = await getPrisma().category.findUniqueOrThrow({
      where: { normalizedName: 'electronics' },
    });
    expect(stored.name).toBe('Electronics');

    const duplicate = await request(app)
      .post('/api/v1/categories')
      .set(authHeader(adminToken))
      .send({ name: '  ELECTRONICS ' });
    expect(duplicate.status).toBe(409);
    expect((duplicate.body as ErrorBody).error.code).toBe('CONFLICT');
    await expect(getPrisma().category.count()).resolves.toBe(1);

    const books = await request(app)
      .post('/api/v1/categories')
      .set(authHeader(adminToken))
      .send({ name: 'Books' });
    const booksId = (books.body as CategoryBody).data.id;
    const renameDuplicate = await request(app)
      .patch(`/api/v1/categories/${booksId}`)
      .set(authHeader(adminToken))
      .send({ name: ' electronics ' });
    expect(renameDuplicate.status).toBe(409);

    const invalidPayloads = [
      { name: 'x' },
      { name: 'Valid', description: 'a'.repeat(501) },
      { name: 'Valid', isActive: false },
    ];
    for (const payload of invalidPayloads) {
      const response = await request(app)
        .post('/api/v1/categories')
        .set(authHeader(adminToken))
        .send(payload);
      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('lists, reads and updates categories', async () => {
    const first = await request(app)
      .post('/api/v1/categories')
      .set(authHeader(adminToken))
      .send({ name: 'First Category' });
    const firstId = (first.body as CategoryBody).data.id;
    await request(app)
      .post('/api/v1/categories')
      .set(authHeader(adminToken))
      .send({ name: 'Second Category' });

    const list = await request(app)
      .get('/api/v1/categories')
      .query({ page: '1', limit: '1' })
      .set(authHeader(adminToken));
    const listBody = list.body as CategoryListBody;
    expect(list.status).toBe(200);
    expect(listBody.data).toHaveLength(1);
    expect(listBody.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

    const detail = await request(app)
      .get(`/api/v1/categories/${firstId}`)
      .set(authHeader(adminToken));
    expect(detail.status).toBe(200);
    expect((detail.body as CategoryBody).data.name).toBe('First Category');

    const updated = await request(app)
      .patch(`/api/v1/categories/${firstId}`)
      .set(authHeader(adminToken))
      .send({ name: 'Renamed Category', description: 'Updated description' });
    expect(updated.status).toBe(200);
    expect((updated.body as CategoryBody).data).toMatchObject({
      name: 'Renamed Category',
      description: 'Updated description',
    });

    const cleared = await request(app)
      .patch(`/api/v1/categories/${firstId}`)
      .set(authHeader(adminToken))
      .send({ description: null });
    expect(cleared.status).toBe(200);
    expect((cleared.body as CategoryBody).data.description).toBeNull();

    const emptyBody = await request(app)
      .patch(`/api/v1/categories/${firstId}`)
      .set(authHeader(adminToken))
      .send({});
    expect(emptyBody.status).toBe(400);

    const unknownField = await request(app)
      .patch(`/api/v1/categories/${firstId}`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    expect(unknownField.status).toBe(400);

    const missing = await request(app)
      .get(`/api/v1/categories/${randomUUID()}`)
      .set(authHeader(adminToken));
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await request(app)
      .get('/api/v1/categories/not-a-uuid')
      .set(authHeader(adminToken));
    expect(invalidId.status).toBe(400);
  });

  it('deactivates and reactivates logically without exposing physical deletion', async () => {
    const created = await request(app)
      .post('/api/v1/categories')
      .set(authHeader(adminToken))
      .send({ name: 'Logical Category' });
    const categoryId = (created.body as CategoryBody).data.id;

    const deactivated = await request(app)
      .patch(`/api/v1/categories/${categoryId}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect((deactivated.body as CategoryBody).data.isActive).toBe(false);

    const detail = await request(app)
      .get(`/api/v1/categories/${categoryId}`)
      .set(authHeader(adminToken));
    expect((detail.body as CategoryBody).data.isActive).toBe(false);

    const reactivated = await request(app)
      .patch(`/api/v1/categories/${categoryId}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: true });
    expect(reactivated.status).toBe(200);
    expect((reactivated.body as CategoryBody).data.isActive).toBe(true);

    const invalidStatus = await request(app)
      .patch(`/api/v1/categories/${categoryId}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: 'yes' });
    expect(invalidStatus.status).toBe(400);

    const deletion = await request(app)
      .delete(`/api/v1/categories/${categoryId}`)
      .set(authHeader(adminToken));
    expect(deletion.status).toBe(404);
    expect((deletion.body as ErrorBody).error.code).toBe('NOT_FOUND');
    await expect(
      getPrisma().category.findUnique({ where: { id: categoryId } }),
    ).resolves.not.toBeNull();
  });
});
