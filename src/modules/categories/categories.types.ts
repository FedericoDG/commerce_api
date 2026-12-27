import type { Category } from '@prisma/client';

export interface PublicCategory {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function toPublicCategory(category: Category): PublicCategory {
  return {
    id: category.id,
    name: category.name,
    description: category.description,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

export function normalizeCategoryName(name: string): { name: string; normalizedName: string } {
  const trimmedName = name.trim();

  return {
    name: trimmedName,
    normalizedName: trimmedName.toLowerCase(),
  };
}
