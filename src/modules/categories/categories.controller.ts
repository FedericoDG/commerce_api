import type { Request, Response } from 'express';
import { getValidated } from '../../middlewares/validate.js';
import type { PaginationQuery } from '../../shared/pagination/index.js';
import type { CreateCategoryInput, UpdateCategoryInput } from './categories.schemas.js';
import {
  createManagedCategory,
  getManagedCategory,
  listCategories,
  updateManagedCategory,
  updateManagedCategoryStatus,
} from './categories.service.js';

export async function createCategoryController(
  request: Request,
  response: Response,
): Promise<void> {
  const body = getValidated<CreateCategoryInput>(request).body;

  if (body === undefined) {
    throw new Error('Create category body validation did not run');
  }

  const category = await createManagedCategory(body);
  response.status(201).json({ success: true, data: category });
}

export async function listCategoriesController(
  request: Request,
  response: Response,
): Promise<void> {
  const query = getValidated<never, never, PaginationQuery>(request).query;

  if (query === undefined) {
    throw new Error('List categories query validation did not run');
  }

  const result = await listCategories(query);
  response.status(200).json({ success: true, data: result.data, meta: result.meta });
}

export async function getCategoryController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Get category params validation did not run');
  }

  const category = await getManagedCategory(params.id);
  response.status(200).json({ success: true, data: category });
}

export async function updateCategoryController(
  request: Request,
  response: Response,
): Promise<void> {
  const validated = getValidated<UpdateCategoryInput, { id: string }>(request);

  if (validated.body === undefined || validated.params === undefined) {
    throw new Error('Update category validation did not run');
  }

  const category = await updateManagedCategory(validated.params.id, validated.body);
  response.status(200).json({ success: true, data: category });
}

export async function updateCategoryStatusController(
  request: Request,
  response: Response,
): Promise<void> {
  const validated = getValidated<{ isActive: boolean }, { id: string }>(request);

  if (validated.body === undefined || validated.params === undefined) {
    throw new Error('Update category status validation did not run');
  }

  const category = await updateManagedCategoryStatus(validated.params.id, validated.body.isActive);
  response.status(200).json({ success: true, data: category });
}
