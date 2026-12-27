import { Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors/index.js';
import {
  buildPaginationMeta,
  getPaginationWindow,
  type PaginationMeta,
  type PaginationQuery,
} from '../../shared/pagination/index.js';
import {
  countCategories,
  createCategory,
  findCategories,
  findCategoryById,
  findCategoryByNormalizedName,
} from './categories.repository.js';
import type { CreateCategoryInput, UpdateCategoryInput } from './categories.schemas.js';
import {
  normalizeCategoryName,
  toPublicCategory,
  type PublicCategory,
} from './categories.types.js';

export interface PaginatedCategories {
  data: PublicCategory[];
  meta: PaginationMeta;
}

export async function createManagedCategory(input: CreateCategoryInput): Promise<PublicCategory> {
  const { name, normalizedName } = normalizeCategoryName(input.name);
  const existing = await findCategoryByNormalizedName(normalizedName);

  if (existing !== null) {
    throw new ConflictError('Category name already exists');
  }

  try {
    const category = await createCategory({
      name,
      normalizedName,
      description: input.description ?? null,
    });

    return toPublicCategory(category);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Category name already exists');
    }

    throw error;
  }
}

export async function listCategories(pagination: PaginationQuery): Promise<PaginatedCategories> {
  const { skip, take } = getPaginationWindow(pagination);
  const [categories, total] = await Promise.all([findCategories(skip, take), countCategories()]);

  return {
    data: categories.map(toPublicCategory),
    meta: buildPaginationMeta(pagination.page, pagination.limit, total),
  };
}

export async function getManagedCategory(id: string): Promise<PublicCategory> {
  const category = await findCategoryById(id);

  if (category === null) {
    throw new NotFoundError('Category not found', { categoryId: id });
  }

  return toPublicCategory(category);
}

export async function updateManagedCategory(
  id: string,
  input: UpdateCategoryInput,
): Promise<PublicCategory> {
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

  const normalized = input.name === undefined ? undefined : normalizeCategoryName(input.name);

  try {
    const updatedCategory = await getPrisma().$transaction(async (tx) => {
      const target = await tx.category.findUnique({ where: { id } });

      if (target === null) {
        throw new NotFoundError('Category not found', { categoryId: id });
      }

      if (normalized !== undefined) {
        const existing = await tx.category.findUnique({
          where: { normalizedName: normalized.normalizedName },
        });

        if (existing !== null && existing.id !== id) {
          throw new ConflictError('Category name already exists');
        }
      }

      return tx.category.update({
        where: { id },
        data: {
          ...(normalized === undefined
            ? {}
            : { name: normalized.name, normalizedName: normalized.normalizedName }),
          ...(input.description === undefined ? {} : { description: input.description }),
        },
      });
    });

    return toPublicCategory(updatedCategory);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Category name already exists');
    }

    throw error;
  }
}

export async function updateManagedCategoryStatus(
  id: string,
  isActive: boolean,
): Promise<PublicCategory> {
  const category = await findCategoryById(id);

  if (category === null) {
    throw new NotFoundError('Category not found', { categoryId: id });
  }

  const updated = await getPrisma().category.update({ where: { id }, data: { isActive } });
  return toPublicCategory(updated);
}
