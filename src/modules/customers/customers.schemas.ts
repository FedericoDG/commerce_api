import { z } from 'zod';

const customerEmailSchema = z.string().trim().pipe(z.email());

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: customerEmailSchema,
  phone: z.string().trim().max(30).nullable().optional(),
});

export const updateCustomerSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  email: customerEmailSchema.optional(),
  phone: z.string().trim().max(30).nullable().optional(),
});

export const customerIdParamsSchema = z.object({
  id: z.uuid(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
