import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import {
  AuthenticationError,
  AuthorizationError,
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../src/shared/errors/index.js';

describe('error handler contract', () => {
  it.each([
    {
      error: new ValidationError({ field: 'name' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
    },
    {
      error: new AuthenticationError('Invalid credentials', undefined, 'INVALID_CREDENTIALS'),
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid credentials',
    },
    {
      error: new AuthorizationError(),
      status: 403,
      code: 'FORBIDDEN',
      message: 'Insufficient permissions',
    },
    {
      error: new NotFoundError('Product not found'),
      status: 404,
      code: 'NOT_FOUND',
      message: 'Product not found',
    },
    {
      error: new ConflictError('Duplicate SKU'),
      status: 409,
      code: 'CONFLICT',
      message: 'Duplicate SKU',
    },
    {
      error: new BusinessRuleError(
        'Insufficient stock for product',
        { productId: 'p1', available: 2, requested: 5 },
        'INSUFFICIENT_STOCK',
      ),
      status: 422,
      code: 'INSUFFICIENT_STOCK',
      message: 'Insufficient stock for product',
    },
  ])('maps app errors to the SDD error envelope (%s)', async ({ error, status, code, message }) => {
    const app = express();
    app.get('/failure', () => {
      throw error;
    });
    app.use(errorHandler);

    const response = await request(app).get('/failure');

    expect(response.status).toBe(status);
    expect(response.body).toEqual({
      success: false,
      error: {
        code,
        message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
  });
});
