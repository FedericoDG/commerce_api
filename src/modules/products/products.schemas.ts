import { z } from 'zod';
import { createSortQuerySchema } from '../../shared/pagination/index.js';
import { paginationQuerySchema } from '../../shared/pagination/index.js';

export const PRODUCT_SORT_FIELDS = ['name', 'price', 'createdAt'] as const;

export const productPriceSchema = z
  .union([z.string(), z.number()])
  .transform((value) => (typeof value === 'number' ? value.toString() : value.trim()))
  .refine((value) => /^\d{1,10}(\.\d{1,2})?$/.test(value) && Number(value) > 0, {
    message: 'Price must be a positive decimal with at most 2 decimal places',
  });

const skuSchema = z
  .string()
  .trim()
  .min(3)
  .max(50)
  .transform((value) => value.toUpperCase());

export const createProductSchema = z.object({
  sku: skuSchema,
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(2000).nullable().optional(),
  categoryId: z.uuid(),
  price: productPriceSchema,
});

export const updateProductSchema = z.object({
  sku: skuSchema.optional(),
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  categoryId: z.uuid().optional(),
  price: productPriceSchema.optional(),
});

export const updateProductStatusSchema = z.object({
  isActive: z.boolean(),
});

export const productIdParamsSchema = z.object({
  id: z.uuid(),
});

const productSortQuerySchema = createSortQuerySchema({
  allowedFields: PRODUCT_SORT_FIELDS,
  defaultField: 'createdAt',
  defaultSortOrder: 'desc',
});

export const productListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).optional(),
  categoryId: z.uuid().optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  ...productSortQuerySchema.shape,
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ProductListQuery = z.infer<typeof productListQuerySchema>;
