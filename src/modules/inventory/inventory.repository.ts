import type { Category, InventoryMovement, Prisma, Product } from '@prisma/client';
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

export function findMovements(params: {
  where: Prisma.InventoryMovementWhereInput;
  skip: number;
  take: number;
}): Promise<InventoryMovement[]> {
  return getPrisma().inventoryMovement.findMany({
    where: params.where,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip: params.skip,
    take: params.take,
  });
}

export function countMovements(where: Prisma.InventoryMovementWhereInput): Promise<number> {
  return getPrisma().inventoryMovement.count({ where });
}

export function findMovementById(id: string): Promise<InventoryMovement | null> {
  return getPrisma().inventoryMovement.findUnique({ where: { id } });
}
