import { z, type ZodError } from 'zod';
import { ValidationError } from '../errors/index.js';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export const sortOrders = ['asc', 'desc'] as const;
export type SortOrder = (typeof sortOrders)[number];

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(DEFAULT_PAGE),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface PaginationWindow {
  skip: number;
  take: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SortQueryOptions<Field extends string> {
  allowedFields: readonly [Field, ...Field[]];
  defaultField: Field;
  defaultSortOrder?: SortOrder;
}

function toValidationError(error: ZodError): ValidationError {
  const issues = error.issues.map((issue) => ({
    source: 'query',
    path: issue.path.map(String).join('.'),
    message: issue.message,
    code: issue.code,
  }));

  return new ValidationError({ issues });
}

export function parsePagination(raw: { page?: unknown; limit?: unknown }): PaginationQuery {
  const result = paginationQuerySchema.safeParse(raw);

  if (!result.success) {
    throw toValidationError(result.error);
  }

  return result.data;
}

export function getPaginationWindow(pagination: PaginationQuery): PaginationWindow {
  return {
    skip: (pagination.page - 1) * pagination.limit,
    take: pagination.limit,
  };
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export function createSortQuerySchema<Field extends string>(options: SortQueryOptions<Field>) {
  const allowedFields = options.allowedFields as [Field, ...Field[]];

  return z.object({
    sortBy: z.enum(allowedFields).default(options.defaultField),
    sortOrder: z.enum(sortOrders).default(options.defaultSortOrder ?? 'asc'),
  });
}

export interface SortQuery<Field extends string> {
  sortBy: Field;
  sortOrder: SortOrder;
}

export function parseSort<Field extends string>(
  raw: { sortBy?: unknown; sortOrder?: unknown },
  options: SortQueryOptions<Field>,
): SortQuery<Field> {
  const result = createSortQuerySchema(options).safeParse(raw);

  if (!result.success) {
    throw toValidationError(result.error);
  }

  return result.data;
}
