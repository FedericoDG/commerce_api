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

interface CustomerData {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CustomerBody {
  success: boolean;
  data: CustomerData;
}

interface CustomerListBody {
  success: boolean;
  data: CustomerData[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('customers module', () => {
  const app = createApp();
  let adminToken: string;
  let staffToken: string;

  beforeEach(async () => {
    await resetDatabase();
    const admin: User = await createTestUser({
      role: 'ADMIN',
      email: 'admin-customers@example.com',
    });
    const staff: User = await createTestUser({
      role: 'STAFF',
      email: 'staff-customers@example.com',
    });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('allows ADMIN and STAFF to create, list, read and update customers', async () => {
    const created = await request(app)
      .post('/api/v1/customers')
      .set(authHeader(staffToken))
      .send({ name: 'Jane Doe', email: 'jane@example.com', phone: '+549111111111' });
    const createdBody = created.body as CustomerBody;

    expect(created.status).toBe(201);
    expect(createdBody.data).toMatchObject({
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '+549111111111',
    });

    const list = await request(app).get('/api/v1/customers').set(authHeader(adminToken));
    expect(list.status).toBe(200);
    expect((list.body as CustomerListBody).data).toHaveLength(1);

    const detail = await request(app)
      .get(`/api/v1/customers/${createdBody.data.id}`)
      .set(authHeader(adminToken));
    expect(detail.status).toBe(200);

    const updated = await request(app)
      .patch(`/api/v1/customers/${createdBody.data.id}`)
      .set(authHeader(staffToken))
      .send({ name: 'Jane Smith', phone: null });
    expect(updated.status).toBe(200);
    expect((updated.body as CustomerBody).data).toMatchObject({
      name: 'Jane Smith',
      phone: null,
    });

    const anonymous = await request(app).get('/api/v1/customers');
    expect(anonymous.status).toBe(401);
  });

  it('allows duplicate customer emails and validates payloads', async () => {
    const first = await request(app)
      .post('/api/v1/customers')
      .set(authHeader(staffToken))
      .send({ name: 'First Contact', email: 'shared@example.com' });
    const second = await request(app)
      .post('/api/v1/customers')
      .set(authHeader(adminToken))
      .send({ name: 'Second Contact', email: 'shared@example.com' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    await expect(
      getPrisma().customer.count({ where: { email: 'shared@example.com' } }),
    ).resolves.toBe(2);

    const invalidPayloads = [
      { name: 'J', email: 'valid@example.com' },
      { name: 'Valid Name', email: 'not-an-email' },
      { name: 'Valid Name', email: 'valid@example.com', phone: '1'.repeat(31) },
      { name: 'Valid Name', email: 'valid@example.com', extra: true },
    ];
    for (const payload of invalidPayloads) {
      const response = await request(app)
        .post('/api/v1/customers')
        .set(authHeader(staffToken))
        .send(payload);
      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('paginates customers and validates ids and update payloads', async () => {
    for (const [name, email] of [
      ['Customer One', 'one@example.com'],
      ['Customer Two', 'two@example.com'],
    ]) {
      await request(app)
        .post('/api/v1/customers')
        .set(authHeader(staffToken))
        .send({ name, email });
    }

    const pageOne = await request(app)
      .get('/api/v1/customers')
      .query({ page: '1', limit: '1' })
      .set(authHeader(staffToken));
    const pageOneBody = pageOne.body as CustomerListBody;
    expect(pageOneBody.data).toHaveLength(1);
    expect(pageOneBody.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

    const missing = await request(app)
      .get(`/api/v1/customers/${randomUUID()}`)
      .set(authHeader(staffToken));
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await request(app)
      .get('/api/v1/customers/not-a-uuid')
      .set(authHeader(staffToken));
    expect(invalidId.status).toBe(400);

    const target = pageOneBody.data[0];
    if (target === undefined) {
      throw new Error('customer list is unexpectedly empty');
    }

    const emptyBody = await request(app)
      .patch(`/api/v1/customers/${target.id}`)
      .set(authHeader(adminToken))
      .send({});
    expect(emptyBody.status).toBe(400);

    const invalidEmail = await request(app)
      .patch(`/api/v1/customers/${target.id}`)
      .set(authHeader(adminToken))
      .send({ email: 'bad-email' });
    expect(invalidEmail.status).toBe(400);

    const unknownField = await request(app)
      .patch(`/api/v1/customers/${target.id}`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    expect(unknownField.status).toBe(400);

    const missingUpdate = await request(app)
      .patch(`/api/v1/customers/${randomUUID()}`)
      .set(authHeader(adminToken))
      .send({ name: 'Missing Customer' });
    expect(missingUpdate.status).toBe(404);
  });

  it('does not expose physical deletion of customers', async () => {
    const created = await request(app)
      .post('/api/v1/customers')
      .set(authHeader(staffToken))
      .send({ name: 'No Delete Customer', email: 'nodelete@example.com' });
    const customerId = (created.body as CustomerBody).data.id;

    const deletion = await request(app)
      .delete(`/api/v1/customers/${customerId}`)
      .set(authHeader(adminToken));

    expect(deletion.status).toBe(404);
    expect((deletion.body as ErrorBody).error.code).toBe('NOT_FOUND');
    await expect(
      getPrisma().customer.findUnique({ where: { id: customerId } }),
    ).resolves.not.toBeNull();
  });
});
