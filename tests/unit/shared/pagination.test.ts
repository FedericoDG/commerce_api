import { describe, expect, it } from 'vitest';
import {
  buildPaginationMeta,
  createSortQuerySchema,
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  getPaginationWindow,
  MAX_LIMIT,
  paginationQuerySchema,
  parsePagination,
  parseSort,
} from '../../../src/shared/pagination/index.js';
import { ValidationError } from '../../../src/shared/errors/index.js';

const productSortOptions = {
  allowedFields: ['name', 'price', 'createdAt'] as const,
  defaultField: 'createdAt' as const,
  defaultSortOrder: 'desc' as const,
};

describe('pagination parser', () => {
  it('applies defaults when page and limit are absent', () => {
    const pagination = parsePagination({});

    expect(pagination).toEqual({ page: DEFAULT_PAGE, limit: DEFAULT_LIMIT });
    expect(getPaginationWindow(pagination)).toEqual({ skip: 0, take: 20 });
    expect(buildPaginationMeta(1, 20, 45)).toEqual({
      page: 1,
      limit: 20,
      total: 45,
      totalPages: 3,
    });
  });

  it('coerces query strings and computes skip/take', () => {
    const pagination = parsePagination({ page: '3', limit: '25' });

    expect(pagination).toEqual({ page: 3, limit: 25 });
    expect(getPaginationWindow(pagination)).toEqual({ skip: 50, take: 25 });
  });

  it('accepts boundary values 1 and 100', () => {
    expect(parsePagination({ page: '1', limit: '1' })).toEqual({ page: 1, limit: 1 });
    expect(parsePagination({ page: '1', limit: String(MAX_LIMIT) })).toEqual({
      page: 1,
      limit: MAX_LIMIT,
    });
  });

  it('rejects page below 1 and limit outside 1..100 with safe details', () => {
    expect(() => parsePagination({ page: '0' })).toThrow(ValidationError);
    expect(() => parsePagination({ limit: '0' })).toThrow(ValidationError);
    expect(() => parsePagination({ limit: '101' })).toThrow(ValidationError);

    try {
      parsePagination({ page: '0', limit: '101' });
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const validationError = error as ValidationError;
      expect(validationError.statusCode).toBe(400);
      expect(validationError.code).toBe('VALIDATION_ERROR');
      const details = validationError.details as {
        issues: Array<{ source: string; path: string }>;
      };
      const issueKeys = details.issues.map((issue) => `${issue.source}:${issue.path}`);

      expect(issueKeys).toContain('query:page');
      expect(issueKeys).toContain('query:limit');
    }
  });
});

describe('sort query whitelist', () => {
  it('applies the declared default sort', () => {
    const schema = createSortQuerySchema(productSortOptions);

    expect(schema.parse({})).toEqual({ sortBy: 'createdAt', sortOrder: 'desc' });
    expect(parseSort({}, productSortOptions)).toEqual({
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  it('accepts only whitelisted sort fields and order values', () => {
    expect(parseSort({ sortBy: 'name', sortOrder: 'asc' }, productSortOptions)).toEqual({
      sortBy: 'name',
      sortOrder: 'asc',
    });

    expect(() => parseSort({ sortBy: 'stock' }, productSortOptions)).toThrow(ValidationError);
    expect(() => parseSort({ sortBy: 'passwordHash' }, productSortOptions)).toThrow(
      ValidationError,
    );
    expect(() => parseSort({ sortOrder: 'sideways' }, productSortOptions)).toThrow(ValidationError);
  });
});
