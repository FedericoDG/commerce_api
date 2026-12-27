import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { User } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { verifyAccessToken } from '../../src/shared/security/jwt.js';
import { verifyPassword } from '../../src/shared/security/password.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface RegisterBody {
  success: boolean;
  data: {
    id: string;
    name: string;
    email: string;
    role: string;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
  };
}

interface LoginBody {
  success: boolean;
  data: {
    accessToken: string;
    tokenType: string;
    user: { id: string; name: string; email: string; role: string; isActive: boolean };
  };
}

function getSetCookieHeader(response: { headers: Record<string, unknown> }): string {
  const header = response.headers['set-cookie'];

  if (Array.isArray(header)) {
    return (header as string[]).join('; ');
  }

  return typeof header === 'string' ? header : '';
}

function extractCookieValue(cookieHeader: string, name: string): string | undefined {
  const match = new RegExp(`${name}=([^;]+)`).exec(cookieHeader);
  return match?.[1];
}

async function createAdminSession(): Promise<{ user: User; token: string }> {
  const user = await createTestUser({ role: 'ADMIN', email: 'admin-auth@example.com' });
  return { user, token: getTestAccessToken(user) };
}

describe('auth register and login', () => {
  const app = createApp();

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('AC-001: ADMIN registers a normalized STAFF user without leaking the password', async () => {
    const { token } = await createAdminSession();
    const password = 'SecurePassword123';
    const response = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: '  John Smith  ', email: 'John@Example.com', password });
    const body = response.body as RegisterBody;

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      name: 'John Smith',
      email: 'john@example.com',
      role: 'STAFF',
      isActive: true,
    });
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain(password);

    const stored = await getPrisma().user.findUniqueOrThrow({
      where: { email: 'john@example.com' },
    });
    expect(stored.role).toBe('STAFF');
    expect(stored.passwordHash).not.toContain(password);
    await expect(verifyPassword(stored.passwordHash, password)).resolves.toBe(true);
  });

  it('rejects role assignment in the registration payload and forbids non-ADMIN callers', async () => {
    const { token: adminToken } = await createAdminSession();
    const staff = await createTestUser({ role: 'STAFF', email: 'staff-caller@example.com' });
    const staffToken = getTestAccessToken(staff);

    const withRole = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Elevated User',
        email: 'elevated@example.com',
        password: 'SecurePassword123',
        role: 'ADMIN',
      });
    const withRoleBody = withRole.body as ErrorBody;
    expect(withRole.status).toBe(400);
    expect(withRoleBody.error.code).toBe('VALIDATION_ERROR');
    await expect(
      getPrisma().user.count({ where: { email: 'elevated@example.com' } }),
    ).resolves.toBe(0);

    const anonymous = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'No Token', email: 'notoken@example.com', password: 'SecurePassword123' });
    expect(anonymous.status).toBe(401);

    const staffCall = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'Staff Call', email: 'staffcall@example.com', password: 'SecurePassword123' });
    expect(staffCall.status).toBe(403);
    expect((staffCall.body as ErrorBody).error.code).toBe('FORBIDDEN');
  });

  it('AC-002: rejects duplicate emails with 409 regardless of case', async () => {
    const { token } = await createAdminSession();
    await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'First User', email: 'duplicate@example.com', password: 'SecurePassword123' });

    const duplicate = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Second User', email: 'DUPLICATE@example.com', password: 'SecurePassword123' });

    expect(duplicate.status).toBe(409);
    expect((duplicate.body as ErrorBody).error.code).toBe('CONFLICT');
    await expect(getPrisma().user.count()).resolves.toBe(2);
  });

  it('AC-003: valid login returns an access token and sets an HttpOnly refresh cookie', async () => {
    const password = 'CorrectPassword123!';
    const user = await createTestUser({ email: 'login@example.com', password, role: 'STAFF' });

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'LOGIN@Example.com', password });
    const body = response.body as LoginBody;
    const cookieHeader = getSetCookieHeader(response);
    const refreshToken = extractCookieValue(cookieHeader, 'refresh_token');

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.tokenType).toBe('Bearer');
    expect(body.data.user).toMatchObject({
      id: user.id,
      email: 'login@example.com',
      role: 'STAFF',
    });
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    expect(verifyAccessToken(body.data.accessToken)).toMatchObject({ sub: user.id, role: 'STAFF' });

    expect(refreshToken).toBeDefined();
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Lax');
    expect(cookieHeader).toContain('Path=/api/v1/auth');
    expect(JSON.stringify(response.body)).not.toContain(refreshToken ?? 'missing-token');

    const storedTokens = await getPrisma().refreshToken.findMany({ where: { userId: user.id } });
    expect(storedTokens).toHaveLength(1);
    const stored = storedTokens[0];
    if (stored === undefined) {
      throw new Error('refresh token was not persisted');
    }
    expect(stored.tokenHash).not.toBe(refreshToken);
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.revokedAt).toBeNull();
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('AC-004: invalid login never reveals whether the email exists', async () => {
    await createTestUser({ email: 'existing@example.com', password: 'CorrectPassword123!' });

    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'unknown@example.com', password: 'CorrectPassword123!' });
    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'existing@example.com', password: 'WrongPassword123!' });

    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(unknownEmail.body).toEqual({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });
    expect(getSetCookieHeader(unknownEmail)).toBe('');
    expect(getSetCookieHeader(wrongPassword)).toBe('');
  });

  it('AC-005: inactive users cannot authenticate', async () => {
    const password = 'InactivePassword123!';
    const user = await createTestUser({
      email: 'inactive@example.com',
      password,
      isActive: false,
    });

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'inactive@example.com', password });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });
    expect(getSetCookieHeader(response)).toBe('');
    await expect(getPrisma().refreshToken.count({ where: { userId: user.id } })).resolves.toBe(0);
  });
});
