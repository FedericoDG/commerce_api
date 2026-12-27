import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination/index.js';

export const orderStatuses = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const;

export const createOrderItemSchema = z.strictObject({
  productId: z.uuid(),
  quantity: z.number().int().positive(),
});

export const createOrderSchema = z.object({
  customerId: z.uuid(),
  items: z
    .array(createOrderItemSchema)
    .min(1)
    .max(50)
    .refine((items) => new Set(items.map((item) => item.productId)).size === items.length, {
      message: 'Duplicate products are not allowed in order items',
    }),
});

export const orderIdParamsSchema = z.object({
  id: z.uuid(),
});

export const listOrdersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(orderStatuses).optional(),
  customerId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderListQuery = z.infer<typeof listOrdersQuerySchema>;
