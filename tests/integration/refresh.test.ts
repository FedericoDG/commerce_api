import request, { type Response } from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { verifyAccessToken } from '../../src/shared/security/jwt.js';
import { createTestUser } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string };
}

interface RefreshBody {
  success: boolean;
  data: { accessToken: string; tokenType: string; user: { id: string; email: string } };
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
): Promise<{ refreshToken: string; userId: string }> {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password });
  const body = response.body as RefreshBody;

  expect(response.status).toBe(200);
  return { refreshToken: extractRefreshToken(response), userId: body.data.user.id };
}

function refreshCall(app: ReturnType<typeof createApp>, refreshToken?: string) {
  const pending = request(app).post('/api/v1/auth/refresh');
  return refreshToken === undefined
    ? pending
    : pending.set('Cookie', [`refresh_token=${refreshToken}`]);
}

describe('refresh token rotation', () => {
  const app = createApp();
  const password = 'CorrectPassword123!';

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('rotates the refresh token, persists only hashes and links the replacement', async () => {
    const user = await createTestUser({ email: 'rotate@example.com', password });
    const first = await loginAs(app, 'rotate@example.com', password);
    const originalRecord = await getPrisma().refreshToken.findFirstOrThrow({
      where: { userId: user.id },
    });

    const response = await refreshCall(app, first.refreshToken);
    const body = response.body as RefreshBody;
    const rotatedToken = extractRefreshToken(response);

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.user).toMatchObject({ id: user.id, email: 'rotate@example.com' });
    expect(verifyAccessToken(body.data.accessToken)).toMatchObject({ sub: user.id });
    expect(rotatedToken).not.toBe(first.refreshToken);
    expect(getSetCookieHeader(response)).toContain('HttpOnly');
    expect(JSON.stringify(response.body)).not.toContain(rotatedToken);

    const records = await getPrisma().refreshToken.findMany({ where: { userId: user.id } });
    expect(records).toHaveLength(2);
    const oldRecord = records.find((record) => record.id === originalRecord.id);
    const newRecord = records.find((record) => record.id !== originalRecord.id);

    expect(oldRecord?.revokedAt).not.toBeNull();
    expect(oldRecord?.replacedByTokenId).toBe(newRecord?.id);
    expect(newRecord?.familyId).toBe(oldRecord?.familyId);
    expect(newRecord?.revokedAt).toBeNull();
    expect(newRecord?.tokenHash).not.toBe(rotatedToken);
    expect(newRecord?.tokenHash).toMatch(/^[a-f0-9]{64}$/);

    const secondRefresh = await refreshCall(app, rotatedToken);
    expect(secondRefresh.status).toBe(200);
  });

  it('AC-006: rejects revoked or reused refresh tokens and revokes the whole family', async () => {
    const user = await createTestUser({ email: 'reuse@example.com', password });
    const first = await loginAs(app, 'reuse@example.com', password);

    const rotation = await refreshCall(app, first.refreshToken);
    expect(rotation.status).toBe(200);
    const secondToken = extractRefreshToken(rotation);

    const reuse = await refreshCall(app, first.refreshToken);
    expect(reuse.status).toBe(401);
    expect(reuse.body).toEqual({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Invalid or expired refresh token' },
    });

    const activeTokens = await getPrisma().refreshToken.count({
      where: { userId: user.id, revokedAt: null },
    });
    expect(activeTokens).toBe(0);

    const afterFamilyRevoked = await refreshCall(app, secondToken);
    expect(afterFamilyRevoked.status).toBe(401);
    expect((afterFamilyRevoked.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
  });

  it('rejects missing, unknown and expired refresh tokens', async () => {
    const user = await createTestUser({ email: 'expired@example.com', password });
    const session = await loginAs(app, 'expired@example.com', password);

    const missing = await refreshCall(app);
    expect(missing.status).toBe(401);
    expect((missing.body as ErrorBody).error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Invalid or expired refresh token',
    });

    const unknown = await refreshCall(app, 'unknown-refresh-token-value');
    expect(unknown.status).toBe(401);

    await getPrisma().refreshToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await refreshCall(app, session.refreshToken);
    expect(expired.status).toBe(401);
  });

  it('rejects refresh for inactive users', async () => {
    const user = await createTestUser({ email: 'inactive-refresh@example.com', password });
    const session = await loginAs(app, 'inactive-refresh@example.com', password);

    await getPrisma().user.update({ where: { id: user.id }, data: { isActive: false } });
    const response = await refreshCall(app, session.refreshToken);

    expect(response.status).toBe(401);
    await expect(
      getPrisma().refreshToken.count({ where: { userId: user.id, revokedAt: null } }),
    ).resolves.toBe(0);
  });
});
