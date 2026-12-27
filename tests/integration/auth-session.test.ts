import request, { type Response } from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string };
}

interface SessionBody {
  success: boolean;
  data: {
    accessToken: string;
    tokenType: string;
    user: { id: string; email: string };
  };
}

interface MeBody {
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

function getSetCookieHeader(response: Response): string {
  const header = response.headers['set-cookie'];

  if (Array.isArray(header)) {
    return (header as string[]).join('; ');
  }

  return typeof header === 'string' ? header : '';
}

function extractRefreshToken(response: Response): string {
  const match = /refresh_token=([^;]+)/.exec(getSetCookieHeader(response));
  if (match?.[1] === undefined) {
    throw new Error('refresh_token cookie is missing');
  }
  return match[1];
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  email: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string; userId: string }> {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password });
  const body = response.body as SessionBody;

  expect(response.status).toBe(200);
  return {
    accessToken: body.data.accessToken,
    refreshToken: extractRefreshToken(response),
    userId: body.data.user.id,
  };
}

function refreshCall(app: ReturnType<typeof createApp>, refreshToken: string) {
  return request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', [`refresh_token=${refreshToken}`]);
}

describe('logout and current user', () => {
  const app = createApp();
  const password = 'CorrectPassword123!';

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('logout revokes the refresh token, clears the cookie and blocks renewal', async () => {
    const user = await createTestUser({ email: 'logout@example.com', password });
    const session = await loginAs(app, 'logout@example.com', password);

    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .set('Cookie', [`refresh_token=${session.refreshToken}`]);

    expect(logout.status).toBe(204);
    expect(logout.text).toBe('');
    expect(getSetCookieHeader(logout)).toContain('refresh_token=;');
    expect(getSetCookieHeader(logout)).toContain('Path=/api/v1/auth');

    const stored = await getPrisma().refreshToken.findFirstOrThrow({
      where: { userId: user.id },
    });
    expect(stored.revokedAt).not.toBeNull();

    const renewal = await refreshCall(app, session.refreshToken);
    expect(renewal.status).toBe(401);
    expect((renewal.body as ErrorBody).error.code).toBe('UNAUTHORIZED');

    const repeated = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .set('Cookie', [`refresh_token=${session.refreshToken}`]);
    expect(repeated.status).toBe(204);
  });

  it('requires authentication for logout and only revokes refresh tokens owned by the caller', async () => {
    await createTestUser({ email: 'owner@example.com', password });
    await createTestUser({ email: 'other@example.com', password });
    const owner = await loginAs(app, 'owner@example.com', password);
    const other = await loginAs(app, 'other@example.com', password);

    const anonymous = await request(app).post('/api/v1/auth/logout');
    expect(anonymous.status).toBe(401);

    const crossUserLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${other.accessToken}`)
      .set('Cookie', [`refresh_token=${owner.refreshToken}`]);
    expect(crossUserLogout.status).toBe(204);

    const stored = await getPrisma().refreshToken.findFirstOrThrow({
      where: { userId: owner.userId },
    });
    expect(stored.revokedAt).toBeNull();

    const renewal = await refreshCall(app, owner.refreshToken);
    expect(renewal.status).toBe(200);
  });

  it('GET /auth/me returns the authenticated user without secrets', async () => {
    const user = await createTestUser({
      email: 'me@example.com',
      name: 'Current User',
      password,
      role: 'ADMIN',
    });
    const session = await loginAs(app, 'me@example.com', password);

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    const body = response.body as MeBody;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      id: user.id,
      name: 'Current User',
      email: 'me@example.com',
      role: 'ADMIN',
      isActive: true,
    });
    expect(typeof body.data.createdAt).toBe('string');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('GET /auth/me requires a valid and active authenticated session', async () => {
    const active = await createTestUser({ email: 'me-active@example.com', password });
    const inactive = await createTestUser({
      email: 'me-inactive@example.com',
      password,
      isActive: false,
    });

    const anonymous = await request(app).get('/api/v1/auth/me');
    const expired = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${getTestAccessToken(active, { expiresIn: -1 })}`);
    const inactiveCall = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${getTestAccessToken(inactive)}`);

    expect(anonymous.status).toBe(401);
    expect(expired.status).toBe(401);
    expect(inactiveCall.status).toBe(401);
    expect((inactiveCall.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
  });
});
