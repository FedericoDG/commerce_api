import type { Request, Response } from 'express';
import { getValidated } from '../../middlewares/validate.js';
import type { PaginationQuery } from '../../shared/pagination/index.js';
import type { CreateCustomerInput, UpdateCustomerInput } from './customers.schemas.js';
import {
  createManagedCustomer,
  getManagedCustomer,
  listCustomers,
  updateManagedCustomer,
} from './customers.service.js';

export async function createCustomerController(
  request: Request,
  response: Response,
): Promise<void> {
  const body = getValidated<CreateCustomerInput>(request).body;

  if (body === undefined) {
    throw new Error('Create customer body validation did not run');
  }

  const customer = await createManagedCustomer(body);
  response.status(201).json({ success: true, data: customer });
}

export async function listCustomersController(request: Request, response: Response): Promise<void> {
  const query = getValidated<never, never, PaginationQuery>(request).query;

  if (query === undefined) {
    throw new Error('List customers query validation did not run');
  }

  const result = await listCustomers(query);
  response.status(200).json({ success: true, data: result.data, meta: result.meta });
}

export async function getCustomerController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Get customer params validation did not run');
  }

  const customer = await getManagedCustomer(params.id);
  response.status(200).json({ success: true, data: customer });
}

export async function updateCustomerController(
  request: Request,
  response: Response,
): Promise<void> {
  const validated = getValidated<UpdateCustomerInput, { id: string }>(request);

  if (validated.body === undefined || validated.params === undefined) {
    throw new Error('Update customer validation did not run');
  }

  const customer = await updateManagedCustomer(validated.params.id, validated.body);
  response.status(200).json({ success: true, data: customer });
}
