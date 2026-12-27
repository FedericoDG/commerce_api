import express from 'express';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { resetEnvCache } from '../../src/config/env.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';

const testEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL:
    'postgresql://commerce:commerce_dev_password@localhost:55432/commerce_api?schema=public',
  JWT_ACCESS_SECRET: 'test-secret-that-is-longer-than-thirty-two-characters',
  JWT_ACCESS_EXPIRES_IN: '15m',
  REFRESH_TOKEN_TTL_DAYS: '7',
  APP_CURRENCY: 'USD',
  CORS_ORIGIN: 'http://localhost:3000',
  RATE_LIMIT_WINDOW_MS: '900000',
  RATE_LIMIT_MAX: '100',
};

describe('HTTP application foundation', () => {
  beforeEach(() => {
    for (const [key, value] of Object.entries(testEnv)) {
      vi.stubEnv(key, value);
    }
    resetEnvCache();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it('responds to GET /health with the success envelope', async () => {
    const app = createApp();
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: { status: 'ok' } });
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('returns the error envelope for unknown routes', async () => {
    const app = createApp();
    const response = await request(app).get('/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    });
  });

  it('returns the error envelope for malformed JSON bodies', async () => {
    const app = createApp();
    const response = await request(app)
      .post('/api/v1/anything')
      .set('content-type', 'application/json')
      .send('{"invalid"');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid JSON body' },
    });
  });

  it('hides internal error details behind the error envelope', async () => {
    const app = express();
    app.get('/boom', () => {
      throw new Error('sensitive internal detail');
    });
    app.use(errorHandler);

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(JSON.stringify(response.body)).not.toContain('sensitive internal detail');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });
});
