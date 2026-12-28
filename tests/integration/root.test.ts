import { createRequire } from 'node:module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';

const require = createRequire(import.meta.url);
const packageJson = require('../../package.json') as { version?: string };

describe('service root endpoint', () => {
  const app = createApp();

  it('returns service metadata with documentation and health links', async () => {
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        name: 'Commerce API',
        version: packageJson.version,
        apiVersion: 'v1',
        documentation: '/api/docs',
        openapi: '/api/docs.json',
        health: '/health',
        readiness: '/health/ready',
      },
    });
  });
});
