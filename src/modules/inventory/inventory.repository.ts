import type { Category, Product } from '@prisma/client';
import { getPrisma } from '../../config/database.js';

export type InventoryProductRecord = Product & { category: Pick<Category, 'id' | 'name'> };

export function findInventoryProducts(
  skip: number,
  take: number,
): Promise<InventoryProductRecord[]> {
  return getPrisma().product.findMany({
    include: { category: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip,
    take,
  });
}

export function countInventoryProducts(): Promise<number> {
  return getPrisma().product.count();
}

export function findInventoryProductById(
  productId: string,
): Promise<InventoryProductRecord | null> {
  return getPrisma().product.findUnique({
    where: { id: productId },
    include: { category: { select: { id: true, name: true } } },
  });
}
