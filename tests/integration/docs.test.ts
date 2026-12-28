import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';

interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<
    string,
    Record<string, { responses: Record<string, unknown>; security?: unknown[] }>
  >;
  components: { securitySchemes: Record<string, unknown> };
}

const expectedOperations: Array<[string, string]> = [
  ['/api/v1/auth/register', 'post'],
  ['/api/v1/auth/login', 'post'],
  ['/api/v1/auth/refresh', 'post'],
  ['/api/v1/auth/logout', 'post'],
  ['/api/v1/auth/me', 'get'],
  ['/api/v1/users', 'post'],
  ['/api/v1/users', 'get'],
  ['/api/v1/users/{id}', 'get'],
  ['/api/v1/users/{id}', 'patch'],
  ['/api/v1/users/{id}/status', 'patch'],
  ['/api/v1/categories', 'post'],
  ['/api/v1/categories', 'get'],
  ['/api/v1/categories/{id}', 'get'],
  ['/api/v1/categories/{id}', 'patch'],
  ['/api/v1/categories/{id}/status', 'patch'],
  ['/api/v1/products', 'post'],
  ['/api/v1/products', 'get'],
  ['/api/v1/products/{id}', 'get'],
  ['/api/v1/products/{id}', 'patch'],
  ['/api/v1/products/{id}/status', 'patch'],
  ['/api/v1/inventory', 'get'],
  ['/api/v1/inventory/{productId}', 'get'],
  ['/api/v1/inventory/movements', 'post'],
  ['/api/v1/inventory/movements', 'get'],
  ['/api/v1/inventory/movements/{id}', 'get'],
  ['/api/v1/customers', 'post'],
  ['/api/v1/customers', 'get'],
  ['/api/v1/customers/{id}', 'get'],
  ['/api/v1/customers/{id}', 'patch'],
  ['/api/v1/orders', 'post'],
  ['/api/v1/orders', 'get'],
  ['/api/v1/orders/{id}', 'get'],
  ['/api/v1/orders/{id}/confirm', 'post'],
  ['/api/v1/orders/{id}/complete', 'post'],
  ['/api/v1/orders/{id}/cancel', 'post'],
  ['/health', 'get'],
  ['/health/ready', 'get'],
];

describe('OpenAPI and Swagger documentation', () => {
  const app = createApp();

  it('AC-025: publishes a valid OpenAPI document describing every endpoint', async () => {
    const response = await request(app).get('/api/docs.json');
    const document = response.body as OpenApiDocument;

    expect(response.status).toBe(200);
    expect(document.openapi).toMatch(/^3\./);
    expect(document.info.title).toBe('Commerce API');
    expect(document.info.version).toBe('1.0.0');
    expect(document.components.securitySchemes).toHaveProperty('bearerAuth');
    expect(document.components.securitySchemes).toHaveProperty('refreshCookie');

    for (const [path, method] of expectedOperations) {
      const operation = document.paths[path]?.[method];
      expect(operation, `${method.toUpperCase()} ${path} is not documented`).toBeDefined();
      expect(Object.keys(operation?.responses ?? {}).length).toBeGreaterThan(0);
    }

    expect(document.paths['/api/v1/auth/register']?.post?.security).toEqual([{ bearerAuth: [] }]);
    expect(document.paths['/api/v1/orders/{id}/confirm']?.post?.security).toEqual([
      { bearerAuth: [] },
    ]);
  });

  it('serves Swagger UI without authentication', async () => {
    const response = await request(app).get('/api/docs/');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('Swagger UI');
    expect(response.headers['content-security-policy']).toContain("'unsafe-inline'");
  });
});
