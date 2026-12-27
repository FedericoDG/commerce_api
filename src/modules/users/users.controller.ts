import type { Request, Response } from 'express';
import { getValidated } from '../../middlewares/validate.js';
import type { PaginationQuery } from '../../shared/pagination/index.js';
import type { CreateUserInput, UpdateUserInput, UpdateUserStatusInput } from './users.schemas.js';
import {
  createManagedUser,
  getManagedUser,
  listUsers,
  updateManagedUser,
  updateManagedUserStatus,
} from './users.service.js';

export async function createUserController(request: Request, response: Response): Promise<void> {
  const body = getValidated<CreateUserInput>(request).body;

  if (body === undefined) {
    throw new Error('Create user body validation did not run');
  }

  const user = await createManagedUser(body);
  response.status(201).json({ success: true, data: user });
}

export async function listUsersController(request: Request, response: Response): Promise<void> {
  const query = getValidated<never, never, PaginationQuery>(request).query;

  if (query === undefined) {
    throw new Error('List users query validation did not run');
  }

  const result = await listUsers(query);
  response.status(200).json({ success: true, data: result.data, meta: result.meta });
}

export async function getUserController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Get user params validation did not run');
  }

  const user = await getManagedUser(params.id);
  response.status(200).json({ success: true, data: user });
}

export async function updateUserController(request: Request, response: Response): Promise<void> {
  const validated = getValidated<UpdateUserInput, { id: string }>(request);

  if (validated.body === undefined || validated.params === undefined) {
    throw new Error('Update user validation did not run');
  }

  const user = await updateManagedUser(validated.params.id, validated.body);
  response.status(200).json({ success: true, data: user });
}

export async function updateUserStatusController(
  request: Request,
  response: Response,
): Promise<void> {
  const validated = getValidated<UpdateUserStatusInput, { id: string }>(request);

  if (validated.body === undefined || validated.params === undefined) {
    throw new Error('Update user status validation did not run');
  }

  const user = await updateManagedUserStatus(validated.params.id, validated.body.isActive);
  response.status(200).json({ success: true, data: user });
}
