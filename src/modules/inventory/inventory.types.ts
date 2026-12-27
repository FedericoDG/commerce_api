import type { Category, InventoryMovement, InventoryMovementType, Product } from '@prisma/client';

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

export interface PublicInventoryMovement {
  id: string;
  productId: string;
  userId: string;
  orderId: string | null;
  type: InventoryMovementType;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  reason: string | null;
  createdAt: Date;
}

export function toPublicInventoryMovement(movement: InventoryMovement): PublicInventoryMovement {
  return {
    id: movement.id,
    productId: movement.productId,
    userId: movement.userId,
    orderId: movement.orderId,
    type: movement.type,
    quantity: movement.quantity,
    stockBefore: movement.stockBefore,
    stockAfter: movement.stockAfter,
    reason: movement.reason,
    createdAt: movement.createdAt,
  };
}
