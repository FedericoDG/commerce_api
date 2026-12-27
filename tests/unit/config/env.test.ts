import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../../src/config/env.js';

const validEnv: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  PORT: '4000',
  DATABASE_URL: 'postgresql://commerce:password@localhost:5432/commerce_api?schema=public',
  JWT_ACCESS_SECRET: 'a-very-long-test-secret-with-more-than-32-chars',
  JWT_ACCESS_EXPIRES_IN: '30m',
  REFRESH_TOKEN_TTL_DAYS: '14',
  APP_CURRENCY: 'usd',
  CORS_ORIGIN: 'http://localhost:3000, https://admin.example.com',
  RATE_LIMIT_WINDOW_MS: '60000',
  RATE_LIMIT_MAX: '25',
};

describe('parseEnv', () => {
  it('parses a valid configuration and normalizes values', () => {
    const env = parseEnv(validEnv);

    expect(env).toMatchObject({
      NODE_ENV: 'test',
      PORT: 4000,
      JWT_ACCESS_EXPIRES_IN: '30m',
      REFRESH_TOKEN_TTL_DAYS: 14,
      APP_CURRENCY: 'USD',
      CORS_ORIGIN: ['http://localhost:3000', 'https://admin.example.com'],
      RATE_LIMIT_WINDOW_MS: 60000,
      RATE_LIMIT_MAX: 25,
    });
  });

  it('applies documented defaults when optional values are absent', () => {
    const env = parseEnv({
      DATABASE_URL: validEnv.DATABASE_URL,
      JWT_ACCESS_SECRET: validEnv.JWT_ACCESS_SECRET,
      APP_CURRENCY: 'USD',
      CORS_ORIGIN: 'http://localhost:3000',
    });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.JWT_ACCESS_EXPIRES_IN).toBe('15m');
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
    expect(env.RATE_LIMIT_WINDOW_MS).toBe(900000);
    expect(env.RATE_LIMIT_MAX).toBe(100);
  });

  it('reports missing and invalid required variables with clear messages', () => {
    expect(() => parseEnv({})).toThrow(/Invalid environment configuration/);
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' })).toThrow(
      /DATABASE_URL must use the postgres/,
    );
    expect(() => parseEnv({ ...validEnv, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET must be at least 32 characters/,
    );
    expect(() => parseEnv({ ...validEnv, JWT_ACCESS_EXPIRES_IN: 'soon' })).toThrow(
      /JWT_ACCESS_EXPIRES_IN must be a duration/,
    );
    expect(() => parseEnv({ ...validEnv, APP_CURRENCY: 'XYZ1' })).toThrow(
      /APP_CURRENCY must be a valid ISO 4217 code/,
    );
    expect(() => parseEnv({ ...validEnv, CORS_ORIGIN: 'not-a-url' })).toThrow(/CORS_ORIGIN/);
    expect(() => parseEnv({ ...validEnv, RATE_LIMIT_MAX: '0' })).toThrow(/RATE_LIMIT_MAX/);
  });

  it('rejects wildcard CORS origins in production', () => {
    expect(() => parseEnv({ ...validEnv, NODE_ENV: 'production', CORS_ORIGIN: '*' })).toThrow(
      /CORS_ORIGIN cannot contain \* in production/,
    );
  });

  it('never includes secret values in validation errors', () => {
    const secret = 'super-secret-value-that-must-not-leak-in-errors';

    expect(() =>
      parseEnv({ ...validEnv, JWT_ACCESS_SECRET: 'short', APP_CURRENCY: 'BAD', NODE_ENV: secret }),
    ).toThrow(/Invalid environment configuration/);

    try {
      parseEnv({ ...validEnv, JWT_ACCESS_SECRET: 'short', APP_CURRENCY: 'BAD', NODE_ENV: secret });
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });
});
