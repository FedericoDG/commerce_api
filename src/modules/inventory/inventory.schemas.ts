import { z } from 'zod';

export const inventoryProductParamsSchema = z.object({
  productId: z.uuid(),
});

export const createMovementSchema = z.object({
  productId: z.uuid(),
  type: z.enum(['ENTRY', 'EXIT']),
  quantity: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
});

export type CreateMovementInput = z.infer<typeof createMovementSchema>;
