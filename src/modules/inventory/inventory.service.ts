import { getPrisma } from '../../config/database.js';
import { BusinessRuleError, NotFoundError } from '../../shared/errors/index.js';
import {
  buildPaginationMeta,
  getPaginationWindow,
  type PaginationMeta,
  type PaginationQuery,
} from '../../shared/pagination/index.js';
import {
  countInventoryProducts,
  findInventoryProductById,
  findInventoryProducts,
} from './inventory.repository.js';
import type { CreateMovementInput } from './inventory.schemas.js';
import {
  toInventoryItem,
  toPublicInventoryMovement,
  type InventoryItem,
  type PublicInventoryMovement,
} from './inventory.types.js';

export interface PaginatedInventory {
  data: InventoryItem[];
  meta: PaginationMeta;
}

export async function listInventory(pagination: PaginationQuery): Promise<PaginatedInventory> {
  const { skip, take } = getPaginationWindow(pagination);
  const [products, total] = await Promise.all([
    findInventoryProducts(skip, take),
    countInventoryProducts(),
  ]);

  return {
    data: products.map(toInventoryItem),
    meta: buildPaginationMeta(pagination.page, pagination.limit, total),
  };
}

export async function getInventoryByProductId(productId: string): Promise<InventoryItem> {
  const product = await findInventoryProductById(productId);

  if (product === null) {
    throw new NotFoundError('Product not found', { productId });
  }

  return toInventoryItem(product);
}

export async function createManualMovement(
  input: CreateMovementInput,
  userId: string,
): Promise<PublicInventoryMovement> {
  const movement = await getPrisma().$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: input.productId } });

    if (product === null) {
      throw new NotFoundError('Product not found', { productId: input.productId });
    }

    let stockBefore: number;
    let stockAfter: number;

    if (input.type === 'ENTRY') {
      const updated = await tx.product.update({
        where: { id: input.productId },
        data: { stock: { increment: input.quantity } },
      });

      stockAfter = updated.stock;
      stockBefore = stockAfter - input.quantity;
    } else {
      const updated = await tx.product.updateMany({
        where: { id: input.productId, stock: { gte: input.quantity } },
        data: { stock: { decrement: input.quantity } },
      });

      if (updated.count === 0) {
        const current = await tx.product.findUnique({ where: { id: input.productId } });
        const available = current?.stock ?? 0;

        throw new BusinessRuleError(
          'Insufficient stock for product',
          { productId: input.productId, available, requested: input.quantity },
          'INSUFFICIENT_STOCK',
        );
      }

      const after = await tx.product.findUniqueOrThrow({ where: { id: input.productId } });
      stockAfter = after.stock;
      stockBefore = stockAfter + input.quantity;
    }

    return tx.inventoryMovement.create({
      data: {
        productId: input.productId,
        userId,
        type: input.type,
        quantity: input.quantity,
        stockBefore,
        stockAfter,
        reason: input.reason.trim(),
      },
    });
  });

  return toPublicInventoryMovement(movement);
}
