import type { Category, Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';

export function findCategoryById(id: string): Promise<Category | null> {
  return getPrisma().category.findUnique({ where: { id } });
}

export function findCategoryByNormalizedName(normalizedName: string): Promise<Category | null> {
  return getPrisma().category.findUnique({ where: { normalizedName } });
}

export function createCategory(data: Prisma.CategoryCreateInput): Promise<Category> {
  return getPrisma().category.create({ data });
}

export function findCategories(skip: number, take: number): Promise<Category[]> {
  return getPrisma().category.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip,
    take,
  });
}

export function countCategories(): Promise<number> {
  return getPrisma().category.count();
}
