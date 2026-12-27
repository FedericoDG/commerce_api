import { z } from 'zod';

export const inventoryProductParamsSchema = z.object({
  productId: z.uuid(),
});
