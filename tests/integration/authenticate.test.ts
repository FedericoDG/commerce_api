import jwt from 'jsonwebtoken';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { disconnectDatabase } from '../../src/config/database.js';
import { getEnv } from '../../src/config/env.js';
import { signAccessToken } from '../../src/shared/security/jwt.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string };
}

describe('authenticate middleware', () => {
  const app = createApp();

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  async function registerAttempt(authorization?: string) {
    const pending = request(app).post('/api/v1/auth/register').send({});
    return authorization === undefined ? pending : pending.set('Authorization', authorization);
  }

  it('rejects missing, malformed and invalid authorization headers with 401', async () => {
    const admin = await createTestUser({ role: 'ADMIN' });
    const wrongSecretToken = jwt.sign(
      { sub: admin.id, role: 'ADMIN' },
      'wrong-secret-long-enough-123456',
      {
        expiresIn: 60,
      },
    );

    const calls = [
      await registerAttempt(),
      await registerAttempt('Basic abc'),
      await registerAttempt('Bearer '),
      await registerAttempt('Bearer not-a-jwt'),
      await registerAttempt(`Bearer ${wrongSecretToken}`),
    ];

    for (const response of calls) {
      const body = response.body as ErrorBody;
      expect(response.status).toBe(401);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('rejects expired access tokens with 401', async () => {
    const admin = await createTestUser({ role: 'ADMIN' });
    const expired = getTestAccessToken(admin, { expiresIn: -1 });

    const response = await registerAttempt(`Bearer ${expired}`);

    expect(response.status).toBe(401);
    expect((response.body as ErrorBody).error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Invalid or expired access token',
    });
  });

  it('rejects tokens belonging to inactive or missing users', async () => {
    const inactive = await createTestUser({
      role: 'ADMIN',
      isActive: false,
      email: 'inactive-admin@example.com',
    });
    const missingId = randomUUID();
    const missingUserToken = signAccessToken({ id: missingId, role: 'ADMIN' });

    const inactiveResponse = await registerAttempt(`Bearer ${getTestAccessToken(inactive)}`);
    const missingResponse = await registerAttempt(`Bearer ${missingUserToken}`);

    expect(inactiveResponse.status).toBe(401);
    expect(missingResponse.status).toBe(401);
    expect((inactiveResponse.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
    expect((missingResponse.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
  });

  it('accepts a valid active user token and forwards to the next middleware', async () => {
    const admin = await createTestUser({ role: 'ADMIN' });
    const token = getTestAccessToken(admin);

    const response = await registerAttempt(`Bearer ${token}`);

    // Authentication and ADMIN authorization passed; the empty body fails validation.
    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    expect(getEnv().JWT_ACCESS_SECRET.length).toBeGreaterThan(0);
  });
});
