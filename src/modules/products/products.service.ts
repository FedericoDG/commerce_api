import { Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  buildPaginationMeta,
  getPaginationWindow,
  type PaginationMeta,
} from '../../shared/pagination/index.js';
import {
  countProducts,
  findProductById,
  findProductBySku,
  findProducts,
} from './products.repository.js';
import type {
  CreateProductInput,
  ProductListQuery,
  UpdateProductInput,
} from './products.schemas.js';
import { toPublicProduct, type PublicProduct } from './products.types.js';

export interface PaginatedProducts {
  data: PublicProduct[];
  meta: PaginationMeta;
}

async function assertCategoryAssignable(
  tx: Prisma.TransactionClient,
  categoryId: string,
): Promise<void> {
  const category = await tx.category.findUnique({ where: { id: categoryId } });

  if (category === null) {
    throw new ValidationError({
      issues: [
        {
          source: 'body',
          path: 'categoryId',
          message: 'Category does not exist',
          code: 'custom',
        },
      ],
    });
  }

  if (!category.isActive) {
    throw new BusinessRuleError('Category is not active', { categoryId }, 'CATEGORY_INACTIVE');
  }
}

export async function createManagedProduct(input: CreateProductInput): Promise<PublicProduct> {
  const sku = input.sku.trim().toUpperCase();
  const existing = await findProductBySku(sku);

  if (existing !== null) {
    throw new ConflictError('SKU already exists');
  }

  try {
    const product = await getPrisma().$transaction(async (tx) => {
      await assertCategoryAssignable(tx, input.categoryId);

      return tx.product.create({
        data: {
          categoryId: input.categoryId,
          sku,
          name: input.name.trim(),
          description: input.description ?? null,
          price: input.price,
        },
      });
    });

    return toPublicProduct(product);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('SKU already exists');
    }

    throw error;
  }
}

export async function listProducts(query: ProductListQuery): Promise<PaginatedProducts> {
  const { skip, take } = getPaginationWindow(query);
  const where: Prisma.ProductWhereInput = {
    ...(query.search === undefined
      ? {}
      : {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { sku: { contains: query.search, mode: 'insensitive' } },
          ],
        }),
    ...(query.categoryId === undefined ? {} : { categoryId: query.categoryId }),
    ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
  };
  const orderBy: Prisma.ProductOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { id: 'asc' },
  ];

  const [products, total] = await Promise.all([
    findProducts({ where, skip, take, orderBy }),
    countProducts(where),
  ]);

  return {
    data: products.map(toPublicProduct),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getManagedProduct(id: string): Promise<PublicProduct> {
  const product = await findProductById(id);

  if (product === null) {
    throw new NotFoundError('Product not found', { productId: id });
  }

  return toPublicProduct(product);
}

export async function updateManagedProduct(
  id: string,
  input: UpdateProductInput,
): Promise<PublicProduct> {
  if (Object.keys(input).length === 0) {
    throw new ValidationError({
      issues: [
        {
          source: 'body',
          path: '',
          message: 'At least one field must be provided',
          code: 'custom',
        },
      ],
    });
  }

  const sku = input.sku === undefined ? undefined : input.sku.trim().toUpperCase();

  try {
    const updatedProduct = await getPrisma().$transaction(async (tx) => {
      const target = await tx.product.findUnique({ where: { id } });

      if (target === null) {
        throw new NotFoundError('Product not found', { productId: id });
      }

      if (input.categoryId !== undefined) {
        await assertCategoryAssignable(tx, input.categoryId);
      }

      if (sku !== undefined && sku !== target.sku) {
        const existing = await tx.product.findUnique({ where: { sku } });

        if (existing !== null && existing.id !== id) {
          throw new ConflictError('SKU already exists');
        }
      }

      return tx.product.update({
        where: { id },
        data: {
          ...(sku === undefined ? {} : { sku }),
          ...(input.name === undefined ? {} : { name: input.name.trim() }),
          ...(input.description === undefined ? {} : { description: input.description }),
          ...(input.categoryId === undefined ? {} : { categoryId: input.categoryId }),
          ...(input.price === undefined ? {} : { price: input.price }),
        },
      });
    });

    return toPublicProduct(updatedProduct);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('SKU already exists');
    }

    throw error;
  }
}

export async function updateManagedProductStatus(
  id: string,
  isActive: boolean,
): Promise<PublicProduct> {
  const product = await findProductById(id);

  if (product === null) {
    throw new NotFoundError('Product not found', { productId: id });
  }

  const updated = await getPrisma().product.update({ where: { id }, data: { isActive } });
  return toPublicProduct(updated);
}
