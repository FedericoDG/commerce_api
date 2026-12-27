import { NotFoundError } from '../../shared/errors/index.js';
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
import { toInventoryItem, type InventoryItem } from './inventory.types.js';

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
