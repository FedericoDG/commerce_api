import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { verifyPassword } from '../../src/shared/security/password.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface UserData {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface UserBody {
  success: boolean;
  data: UserData;
}

interface UserListBody {
  success: boolean;
  data: UserData[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('user administration', () => {
  const app = createApp();
  let admin: User;
  let adminToken: string;

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-users@example.com' });
    adminToken = getTestAccessToken(admin);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('AC-024: STAFF cannot administer users and anonymous callers are rejected', async () => {
    const staff = await createTestUser({ role: 'STAFF', email: 'staff-users@example.com' });
    const staffToken = getTestAccessToken(staff);

    const responses = await Promise.all([
      request(app).post('/api/v1/users').set(authHeader(staffToken)).send({}),
      request(app).get('/api/v1/users').set(authHeader(staffToken)),
      request(app).get(`/api/v1/users/${staff.id}`).set(authHeader(staffToken)),
      request(app)
        .patch(`/api/v1/users/${staff.id}`)
        .set(authHeader(staffToken))
        .send({ name: 'X' }),
      request(app)
        .patch(`/api/v1/users/${staff.id}/status`)
        .set(authHeader(staffToken))
        .send({ isActive: false }),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(403);
      expect((response.body as ErrorBody).error.code).toBe('FORBIDDEN');
    }

    const anonymous = await request(app).get('/api/v1/users');
    expect(anonymous.status).toBe(401);
    expect((anonymous.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
  });

  it('ADMIN creates users with role support, normalized email and hashed password', async () => {
    const password = 'SecurePassword123';
    const created = await request(app).post('/api/v1/users').set(authHeader(adminToken)).send({
      name: 'Managed Admin',
      email: 'Managed@Example.com',
      password,
      role: 'ADMIN',
    });
    const createdBody = created.body as UserBody;

    expect(created.status).toBe(201);
    expect(createdBody.data).toMatchObject({
      name: 'Managed Admin',
      email: 'managed@example.com',
      role: 'ADMIN',
      isActive: true,
    });
    expect(JSON.stringify(created.body)).not.toContain('passwordHash');
    const stored = await getPrisma().user.findUniqueOrThrow({
      where: { email: 'managed@example.com' },
    });
    expect(stored.passwordHash.startsWith('$argon2id$')).toBe(true);
    await expect(verifyPassword(stored.passwordHash, password)).resolves.toBe(true);

    const staffDefault = await request(app).post('/api/v1/users').set(authHeader(adminToken)).send({
      name: 'Managed Staff',
      email: 'staff-managed@example.com',
      password,
    });
    expect(staffDefault.status).toBe(201);
    expect((staffDefault.body as UserBody).data.role).toBe('STAFF');

    const duplicate = await request(app).post('/api/v1/users').set(authHeader(adminToken)).send({
      name: 'Duplicate',
      email: 'MANAGED@example.com',
      password,
    });
    expect(duplicate.status).toBe(409);
    expect((duplicate.body as ErrorBody).error.code).toBe('CONFLICT');

    const unknownField = await request(app).post('/api/v1/users').set(authHeader(adminToken)).send({
      name: 'Bad Payload',
      email: 'bad@example.com',
      password,
      isActive: false,
    });
    expect(unknownField.status).toBe(400);
    expect((unknownField.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const shortPassword = await request(app)
      .post('/api/v1/users')
      .set(authHeader(adminToken))
      .send({ name: 'Short Pass', email: 'short@example.com', password: 'short' });
    expect(shortPassword.status).toBe(400);
  });

  it('lists users with pagination metadata and returns user detail', async () => {
    await createTestUser({ email: 'list-1@example.com' });
    await createTestUser({ email: 'list-2@example.com' });

    const firstPage = await request(app)
      .get('/api/v1/users')
      .query({ page: '1', limit: '2' })
      .set(authHeader(adminToken));
    const firstBody = firstPage.body as UserListBody;
    expect(firstPage.status).toBe(200);
    expect(firstBody.data).toHaveLength(2);
    expect(firstBody.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(JSON.stringify(firstPage.body)).not.toContain('passwordHash');

    const secondPage = await request(app)
      .get('/api/v1/users')
      .query({ page: '2', limit: '2' })
      .set(authHeader(adminToken));
    expect((secondPage.body as UserListBody).data).toHaveLength(1);

    const detail = await request(app).get(`/api/v1/users/${admin.id}`).set(authHeader(adminToken));
    expect(detail.status).toBe(200);
    expect((detail.body as UserBody).data).toMatchObject({
      id: admin.id,
      email: 'admin-users@example.com',
      role: 'ADMIN',
    });

    const missing = await request(app)
      .get(`/api/v1/users/${randomUUID()}`)
      .set(authHeader(adminToken));
    expect(missing.status).toBe(404);
    expect((missing.body as ErrorBody).error.code).toBe('NOT_FOUND');

    const invalidId = await request(app)
      .get('/api/v1/users/not-a-uuid')
      .set(authHeader(adminToken));
    expect(invalidId.status).toBe(400);

    const invalidLimit = await request(app)
      .get('/api/v1/users')
      .query({ limit: '101' })
      .set(authHeader(adminToken));
    expect(invalidLimit.status).toBe(400);
  });

  it('updates allowed user fields, validates payloads and rejects duplicate emails', async () => {
    const target = await createTestUser({
      email: 'patch-target@example.com',
      password: 'OldPassword123!',
      role: 'STAFF',
    });

    const updated = await request(app)
      .patch(`/api/v1/users/${target.id}`)
      .set(authHeader(adminToken))
      .send({
        name: 'Updated Name',
        email: 'UPDATED@Example.com',
        password: 'NewPassword123!',
        role: 'ADMIN',
      });
    const updatedBody = updated.body as UserBody;

    expect(updated.status).toBe(200);
    expect(updatedBody.data).toMatchObject({
      id: target.id,
      name: 'Updated Name',
      email: 'updated@example.com',
      role: 'ADMIN',
    });
    const stored = await getPrisma().user.findUniqueOrThrow({ where: { id: target.id } });
    await expect(verifyPassword(stored.passwordHash, 'NewPassword123!')).resolves.toBe(true);
    await expect(verifyPassword(stored.passwordHash, 'OldPassword123!')).resolves.toBe(false);

    const other = await createTestUser({ email: 'patch-other@example.com' });
    const duplicateEmail = await request(app)
      .patch(`/api/v1/users/${other.id}`)
      .set(authHeader(adminToken))
      .send({ email: 'admin-users@example.com' });
    expect(duplicateEmail.status).toBe(409);

    const unknownField = await request(app)
      .patch(`/api/v1/users/${other.id}`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    expect(unknownField.status).toBe(400);
    expect((unknownField.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const emptyBody = await request(app)
      .patch(`/api/v1/users/${other.id}`)
      .set(authHeader(adminToken))
      .send({});
    expect(emptyBody.status).toBe(400);
    expect((emptyBody.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const missing = await request(app)
      .patch(`/api/v1/users/${randomUUID()}`)
      .set(authHeader(adminToken))
      .send({ name: 'Missing User' });
    expect(missing.status).toBe(404);
  });

  it('deactivates and reactivates users and prevents login for inactive users', async () => {
    const password = 'CorrectPassword123!';
    const staff = await createTestUser({ email: 'toggle@example.com', password, role: 'STAFF' });

    const deactivated = await request(app)
      .patch(`/api/v1/users/${staff.id}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect((deactivated.body as UserBody).data.isActive).toBe(false);

    const loginAttempt = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'toggle@example.com', password });
    expect(loginAttempt.status).toBe(401);

    const reactivated = await request(app)
      .patch(`/api/v1/users/${staff.id}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: true });
    expect(reactivated.status).toBe(200);
    expect((reactivated.body as UserBody).data.isActive).toBe(true);

    const loginSuccess = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'toggle@example.com', password });
    expect(loginSuccess.status).toBe(200);
  });

  it('RB-001: prevents deactivating or demoting the last active ADMIN', async () => {
    const deactivate = await request(app)
      .patch(`/api/v1/users/${admin.id}/status`)
      .set(authHeader(adminToken))
      .send({ isActive: false });
    expect(deactivate.status).toBe(422);
    expect((deactivate.body as ErrorBody).error).toMatchObject({
      code: 'LAST_ADMIN_PROTECTED',
      message: 'Cannot deactivate the last active ADMIN',
    });

    const demote = await request(app)
      .patch(`/api/v1/users/${admin.id}`)
      .set(authHeader(adminToken))
      .send({ role: 'STAFF' });
    expect(demote.status).toBe(422);
    expect((demote.body as ErrorBody).error.code).toBe('LAST_ADMIN_PROTECTED');

    const stillActiveAdmin = await getPrisma().user.findUniqueOrThrow({ where: { id: admin.id } });
    expect(stillActiveAdmin.role).toBe('ADMIN');
    expect(stillActiveAdmin.isActive).toBe(true);
  });

  it('allows deactivating an ADMIN when another active ADMIN remains', async () => {
    const secondAdmin = await createTestUser({ role: 'ADMIN', email: 'second-admin@example.com' });
    const secondToken = getTestAccessToken(secondAdmin);

    const deactivateFirst = await request(app)
      .patch(`/api/v1/users/${admin.id}/status`)
      .set(authHeader(secondToken))
      .send({ isActive: false });
    expect(deactivateFirst.status).toBe(200);

    const deactivateLast = await request(app)
      .patch(`/api/v1/users/${secondAdmin.id}/status`)
      .set(authHeader(secondToken))
      .send({ isActive: false });
    expect(deactivateLast.status).toBe(422);
    expect((deactivateLast.body as ErrorBody).error.code).toBe('LAST_ADMIN_PROTECTED');

    await expect(
      getPrisma().user.count({ where: { role: 'ADMIN', isActive: true } }),
    ).resolves.toBe(1);
  });

  it('protects the last active ADMIN under concurrent deactivation attempts', async () => {
    const secondAdmin = await createTestUser({
      role: 'ADMIN',
      email: 'concurrent-admin@example.com',
    });
    const secondToken = getTestAccessToken(secondAdmin);

    const responses = await Promise.all([
      request(app)
        .patch(`/api/v1/users/${admin.id}/status`)
        .set(authHeader(secondToken))
        .send({ isActive: false }),
      request(app)
        .patch(`/api/v1/users/${admin.id}/status`)
        .set(authHeader(secondToken))
        .send({ isActive: false }),
    ]);

    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 422]);

    const activeAdmins = await getPrisma().user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    expect(activeAdmins).toEqual([{ id: secondAdmin.id }]);
  });

  it('does not expose physical deletion of users', async () => {
    const staff = await createTestUser({ email: 'no-delete@example.com' });

    const response = await request(app)
      .delete(`/api/v1/users/${staff.id}`)
      .set(authHeader(adminToken));

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).error.code).toBe('NOT_FOUND');
    await expect(getPrisma().user.findUnique({ where: { id: staff.id } })).resolves.not.toBeNull();
  });
});
