import type { Prisma, User } from '@prisma/client';
import { getPrisma } from '../../config/database.js';

export function findUserByEmail(email: string): Promise<User | null> {
  return getPrisma().user.findUnique({ where: { email } });
}

export function findUserById(id: string): Promise<User | null> {
  return getPrisma().user.findUnique({ where: { id } });
}

export function createUser(data: Prisma.UserCreateInput): Promise<User> {
  return getPrisma().user.create({ data });
}
