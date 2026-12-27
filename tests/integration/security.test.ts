import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { resetEnvCache } from '../../src/config/env.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';

const baseEnv: Record<string, string> = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL:
    'postgresql://commerce:commerce_dev_password@localhost:55432/commerce_api?schema=public',
  JWT_ACCESS_SECRET: 'test-secret-that-is-longer-than-thirty-two-characters',
  JWT_ACCESS_EXPIRES_IN: '15m',
  REFRESH_TOKEN_TTL_DAYS: '7',
  APP_CURRENCY: 'USD',
  CORS_ORIGIN: 'https://allowed.example.com',
  RATE_LIMIT_WINDOW_MS: '60000',
  RATE_LIMIT_MAX: '100',
};

function createAppWithEnv(overrides: Record<string, string> = {}) {
  for (const [key, value] of Object.entries({ ...baseEnv, ...overrides })) {
    vi.stubEnv(key, value);
  }
  resetEnvCache();
  return createApp();
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetEnvCache();
});

describe('common HTTP security', () => {
  it('sets Helmet security headers and hides x-powered-by', async () => {
    const response = await request(createAppWithEnv()).get('/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['strict-transport-security']).toBeDefined();
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('allows configured CORS origins and omits headers for disallowed origins', async () => {
    const app = createAppWithEnv();

    const allowed = await request(app).get('/health').set('Origin', 'https://allowed.example.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://allowed.example.com');

    const disallowed = await request(app).get('/health').set('Origin', 'https://evil.example.com');
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects JSON bodies larger than the configured limit with an envelope', async () => {
    const response = await request(createAppWithEnv())
      .post('/api/v1/anything')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ payload: 'a'.repeat(120 * 1024) }));

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' },
    });
  });

  it('rate limits auth routes and returns the 429 error envelope', async () => {
    const app = createAppWithEnv({ RATE_LIMIT_WINDOW_MS: '60000', RATE_LIMIT_MAX: '2' });

    const first = await request(app).post('/api/v1/auth/login').send({});
    const second = await request(app).post('/api/v1/auth/login').send({});
    const third = await request(app).post('/api/v1/auth/login').send({});

    expect(first.status).toBe(404);
    expect(second.status).toBe(404);
    expect(third.status).toBe(429);
    expect(third.body).toEqual({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests' },
    });
  });

  it('never exposes stack traces or internal messages in production errors', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = express();
    app.get('/boom', () => {
      throw new Error('sensitive boom detail');
    });
    app.use(errorHandler);

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(JSON.stringify(response.body)).not.toContain('sensitive boom detail');
    expect(JSON.stringify(response.body)).not.toContain('stack');
    expect(errorSpy).toHaveBeenCalledWith('[error] GET /boom -> 500 INTERNAL_ERROR');
  });
});
