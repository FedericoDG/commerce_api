import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { getEnv } from '../../../src/config/env.js';
import { AuthenticationError } from '../../../src/shared/errors/index.js';
import { signAccessToken, verifyAccessToken } from '../../../src/shared/security/jwt.js';

describe('access tokens', () => {
  it('signs and verifies access tokens with sub and role claims', () => {
    const token = signAccessToken({ id: 'user-1', role: 'ADMIN' });

    expect(verifyAccessToken(token)).toEqual({ sub: 'user-1', role: 'ADMIN' });
  });

  it('rejects expired, wrongly signed, malformed and incomplete tokens', () => {
    const env = getEnv();
    const expired = jwt.sign({ sub: 'user-1', role: 'STAFF' }, env.JWT_ACCESS_SECRET, {
      expiresIn: -1,
    });
    const wrongSecret = jwt.sign(
      { sub: 'user-1', role: 'STAFF' },
      'another-secret-that-is-long-enough-for-signing',
      { expiresIn: 60 },
    );
    const missingRole = jwt.sign({ sub: 'user-1' }, env.JWT_ACCESS_SECRET, { expiresIn: 60 });

    for (const token of [expired, wrongSecret, 'not-a-jwt', missingRole]) {
      expect(() => verifyAccessToken(token)).toThrow(AuthenticationError);
    }

    try {
      verifyAccessToken(expired);
    } catch (error) {
      expect(error).toMatchObject({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Invalid or expired access token',
      });
    }
  });
});
