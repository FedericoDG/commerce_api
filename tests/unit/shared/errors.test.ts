import { describe, expect, it } from 'vitest';
import {
  AppError,
  AuthenticationError,
  AuthorizationError,
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../src/shared/errors/index.js';

describe('typed application errors', () => {
  it('maps validation errors to 400 VALIDATION_ERROR', () => {
    const error = new ValidationError({ field: 'email' });

    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Validation failed');
    expect(error.details).toEqual({ field: 'email' });
    expect(error.name).toBe('ValidationError');
  });

  it('maps authentication errors to 401 with customizable code', () => {
    expect(new AuthenticationError()).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required',
    });

    expect(
      new AuthenticationError('Invalid credentials', undefined, 'INVALID_CREDENTIALS'),
    ).toMatchObject({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid credentials',
    });
  });

  it('maps authorization errors to 403 FORBIDDEN', () => {
    expect(new AuthorizationError()).toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Insufficient permissions',
    });
  });

  it('maps not-found errors to 404 NOT_FOUND', () => {
    expect(new NotFoundError('Product not found', { productId: 'p1' })).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Product not found',
      details: { productId: 'p1' },
    });
  });

  it('maps conflict errors to 409 CONFLICT', () => {
    expect(new ConflictError('Email already exists')).toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Email already exists',
    });
  });

  it('maps business rule errors to 422 with stable codes', () => {
    expect(new BusinessRuleError('Transition not allowed')).toMatchObject({
      statusCode: 422,
      code: 'BUSINESS_RULE_VIOLATION',
      message: 'Transition not allowed',
    });

    expect(
      new BusinessRuleError(
        'Insufficient stock for product',
        { productId: 'p1', available: 2, requested: 5 },
        'INSUFFICIENT_STOCK',
      ),
    ).toMatchObject({
      statusCode: 422,
      code: 'INSUFFICIENT_STOCK',
      message: 'Insufficient stock for product',
      details: { productId: 'p1', available: 2, requested: 5 },
    });
  });
});
