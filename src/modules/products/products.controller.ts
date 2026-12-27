import type { Request, Response } from 'express';
import { getValidated } from '../../middlewares/validate.js';
import type {
  CreateProductInput,
  ProductListQuery,
  UpdateProductInput,
} from './products.schemas.js';
import {
  createManagedProduct,
  getManagedProduct,
  listProducts,
  updateManagedProduct,
  updateManagedProductStatus,
} from './products.service.js';

export async function createProductController(request: Request, response: Response): Promise<void> {
  const body = getValidated<CreateProductInput>(request).body;

  if (body === undefined) {
    throw new Error('Create product body validation did not run');
  }

  const product = await createManagedProduct(body);
  response.status(201).json({ success: true, data: product });
}

export async function listProductsController(request: Request, response: Response): Promise<void> {
  const query = getValidated<never, never, ProductListQuery>(request).query;

  if (query === undefined) {
    throw new Error('List products query validation did not run');
  }

  const result = await listProducts(query);
  response.status(200).json({ success: true, data: result.data, meta: result.meta });
}

export async function getProductController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Get product params validation did not run');
  }

  const product = await getManagedProduct(params.id);
  response.status(200).json({ success: true, data: product });
}

export async function updateProductController(request: Request, response: Response): Promise<void> {
  const validated = getValidated<UpdateProductInput, { id: string }>(request);

  if (validated.body === undefined || validated.params === undefined) {
    throw new Error('Update product validation did not run');
  }

  const product = await updateManagedProduct(validated.params.id, validated.body);
  response.status(200).json({ success: true, data: product });
}

export async function updateProductStatusController(
  request: Request,
  response: Response,
): Promise<void> {
  const validated = getValidated<{ isActive: boolean }, { id: string }>(request);

  if (validated.body === undefined || validated.params === undefined) {
    throw new Error('Update product status validation did not run');
  }

  const product = await updateManagedProductStatus(validated.params.id, validated.body.isActive);
  response.status(200).json({ success: true, data: product });
}
