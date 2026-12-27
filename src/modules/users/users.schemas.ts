import { z } from 'zod';

export const userEmailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: userEmailSchema,
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters long')
    .max(128, 'Password must be at most 128 characters long'),
  role: z.enum(['ADMIN', 'STAFF']).default('STAFF'),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: userEmailSchema.optional(),
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters long')
    .max(128, 'Password must be at most 128 characters long')
    .optional(),
  role: z.enum(['ADMIN', 'STAFF']).optional(),
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

export const userIdParamsSchema = z.object({
  id: z.uuid(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
