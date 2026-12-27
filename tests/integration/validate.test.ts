import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { getValidated, validate } from '../../src/middlewares/validate.js';

const validId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

interface ValidationErrorBody {
  success: boolean;
  error: {
    code: string;
    message: string;
    details: {
      issues: Array<{ source: string; path: string; message: string; code: string }>;
    };
  };
}

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.post(
    '/items/:id',
    validate({
      params: z.object({ id: z.uuid() }),
      query: z.object({ page: z.coerce.number().int().min(1).default(1) }),
      body: z.object({ name: z.string().trim().min(2) }),
    }),
    (req, res) => {
      const data = getValidated<{ name: string }, { id: string }, { page: number }>(req);
      res.status(200).json({ success: true, data });
    },
  );
  app.use(errorHandler);
  return app;
}

describe('validation middleware', () => {
  it('passes parsed and coerced values to the handler', async () => {
    const response = await request(createTestApp())
      .post(`/items/${validId}`)
      .query({ page: '2' })
      .send({ name: '  Keyboard  ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        params: { id: validId },
        query: { page: 2 },
        body: { name: 'Keyboard' },
      },
    });
  });

  it('rejects unknown fields in write bodies without echoing their values', async () => {
    const response = await request(createTestApp())
      .post(`/items/${validId}`)
      .send({ name: 'Keyboard', extraField: 'hidden-secret-value' });

    const body = response.body as ValidationErrorBody;

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.issues).toEqual([
      expect.objectContaining({
        source: 'body',
        path: 'extraField',
        code: 'unrecognized_keys',
      }),
    ]);
    expect(JSON.stringify(response.body)).not.toContain('hidden-secret-value');
  });

  it('reports params, query and body issues together with safe details', async () => {
    const response = await request(createTestApp())
      .post('/items/not-a-uuid')
      .query({ page: '0' })
      .send({ name: 'x' });

    const body = response.body as ValidationErrorBody;

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');

    const issues = body.error.details.issues;
    const sources = issues.map((issue) => issue.source);

    expect(sources).toEqual(expect.arrayContaining(['params', 'query', 'body']));
    expect(issues.every((issue) => typeof issue.path === 'string')).toBe(true);
    expect(issues.every((issue) => typeof issue.message === 'string')).toBe(true);
    expect(issues.every((issue) => typeof issue.code === 'string')).toBe(true);
  });
});
