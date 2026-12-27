import type { Request, Response } from 'express';
import { getAuthenticatedUser } from '../../middlewares/authenticate.js';
import { getValidated } from '../../middlewares/validate.js';
import { AuthorizationError } from '../../shared/errors/index.js';
import type { PaginationQuery } from '../../shared/pagination/index.js';
import type { CreateMovementInput, MovementListQuery } from './inventory.schemas.js';
import {
  createManualMovement,
  getInventoryByProductId,
  getMovementById,
  listInventory,
  listMovements,
} from './inventory.service.js';

export async function listInventoryController(request: Request, response: Response): Promise<void> {
  const query = getValidated<never, never, PaginationQuery>(request).query;

  if (query === undefined) {
    throw new Error('List inventory query validation did not run');
  }

  const result = await listInventory(query);
  response.status(200).json({ success: true, data: result.data, meta: result.meta });
}

export async function getInventoryController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { productId: string }>(request).params;

  if (params === undefined) {
    throw new Error('Get inventory params validation did not run');
  }

  const item = await getInventoryByProductId(params.productId);
  response.status(200).json({ success: true, data: item });
}

export async function createMovementController(
  request: Request,
  response: Response,
): Promise<void> {
  const body = getValidated<CreateMovementInput>(request).body;

  if (body === undefined) {
    throw new Error('Create movement body validation did not run');
  }

  const authenticatedUser = getAuthenticatedUser(request);
  const movement = await createManualMovement(body, authenticatedUser.id);
  response.status(201).json({ success: true, data: movement });
}

export async function listMovementsController(request: Request, response: Response): Promise<void> {
  const query = getValidated<never, never, MovementListQuery>(request).query;

  if (query === undefined) {
    throw new Error('List movements query validation did not run');
  }

  const authenticatedUser = getAuthenticatedUser(request);

  if (query.userId !== undefined && authenticatedUser.role !== 'ADMIN') {
    throw new AuthorizationError('Insufficient permissions', { filter: 'userId' });
  }

  const result = await listMovements(query);
  response.status(200).json({ success: true, data: result.data, meta: result.meta });
}

export async function getMovementController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Get movement params validation did not run');
  }

  const movement = await getMovementById(params.id);
  response.status(200).json({ success: true, data: movement });
}
