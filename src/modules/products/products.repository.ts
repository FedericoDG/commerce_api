import type { Prisma, Product } from '@prisma/client';
import { getPrisma } from '../../config/database.js';

export function findProductById(id: string): Promise<Product | null> {
  return getPrisma().product.findUnique({ where: { id } });
}

export function findProductBySku(sku: string): Promise<Product | null> {
  return getPrisma().product.findUnique({ where: { sku } });
}

export function createProduct(data: Prisma.ProductUncheckedCreateInput): Promise<Product> {
  return getPrisma().product.create({ data });
}

export function findProducts(params: {
  where: Prisma.ProductWhereInput;
  skip: number;
  take: number;
  orderBy: Prisma.ProductOrderByWithRelationInput[];
}): Promise<Product[]> {
  return getPrisma().product.findMany(params);
}

export function countProducts(where: Prisma.ProductWhereInput): Promise<number> {
  return getPrisma().product.count({ where });
}
