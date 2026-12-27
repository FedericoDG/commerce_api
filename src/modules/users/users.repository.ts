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

export function findUsers(skip: number, take: number): Promise<User[]> {
  return getPrisma().user.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip,
    take,
  });
}

export function countUsers(): Promise<number> {
  return getPrisma().user.count();
}
