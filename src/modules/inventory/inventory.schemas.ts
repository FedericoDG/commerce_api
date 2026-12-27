import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination/index.js';

export const inventoryProductParamsSchema = z.object({
  productId: z.uuid(),
});

export const createMovementSchema = z.object({
  productId: z.uuid(),
  type: z.enum(['ENTRY', 'EXIT']),
  quantity: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
});

export const movementIdParamsSchema = z.object({
  id: z.uuid(),
});

export const listMovementsQuerySchema = paginationQuerySchema.extend({
  productId: z.uuid().optional(),
  type: z.enum(['ENTRY', 'EXIT', 'ORDER_OUT', 'ORDER_RETURN']).optional(),
  userId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});

export type CreateMovementInput = z.infer<typeof createMovementSchema>;
export type MovementListQuery = z.infer<typeof listMovementsQuerySchema>;
