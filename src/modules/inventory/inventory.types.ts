import type { Category, Product } from '@prisma/client';

export interface InventoryItem {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  isActive: boolean;
  categoryId: string;
  categoryName: string;
}

export function toInventoryItem(
  product: Product & { category: Pick<Category, 'id' | 'name'> },
): InventoryItem {
  return {
    productId: product.id,
    sku: product.sku,
    name: product.name,
    stock: product.stock,
    isActive: product.isActive,
    categoryId: product.categoryId,
    categoryName: product.category.name,
  };
}
