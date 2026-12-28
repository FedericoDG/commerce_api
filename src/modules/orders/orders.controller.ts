import type { Request, Response } from 'express';
import { getAuthenticatedUser } from '../../middlewares/authenticate.js';
import { getValidated } from '../../middlewares/validate.js';
import type { CreateOrderInput, OrderListQuery } from './orders.schemas.js';
import {
  cancelManagedOrder,
  completeManagedOrder,
  confirmManagedOrder,
  createManagedOrder,
  getManagedOrder,
  listManagedOrders,
} from './orders.service.js';

export async function createOrderController(request: Request, response: Response): Promise<void> {
  const body = getValidated<CreateOrderInput>(request).body;

  if (body === undefined) {
    throw new Error('Create order body validation did not run');
  }

  const authenticatedUser = getAuthenticatedUser(request);
  const order = await createManagedOrder(body, authenticatedUser.id);
  response.status(201).json({ success: true, data: order });
}

export async function listOrdersController(request: Request, response: Response): Promise<void> {
  const query = getValidated<never, never, OrderListQuery>(request).query;

  if (query === undefined) {
    throw new Error('List orders query validation did not run');
  }

  const result = await listManagedOrders(query);
  response.status(200).json({ success: true, data: result.data, meta: result.meta });
}

export async function getOrderController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Get order params validation did not run');
  }

  const order = await getManagedOrder(params.id);
  response.status(200).json({ success: true, data: order });
}

export async function confirmOrderController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Confirm order params validation did not run');
  }

  const authenticatedUser = getAuthenticatedUser(request);
  const order = await confirmManagedOrder(params.id, authenticatedUser.id);
  response.status(200).json({ success: true, data: order });
}

export async function completeOrderController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Complete order params validation did not run');
  }

  const order = await completeManagedOrder(params.id);
  response.status(200).json({ success: true, data: order });
}

export async function cancelOrderController(request: Request, response: Response): Promise<void> {
  const params = getValidated<never, { id: string }>(request).params;

  if (params === undefined) {
    throw new Error('Cancel order params validation did not run');
  }

  const authenticatedUser = getAuthenticatedUser(request);
  const order = await cancelManagedOrder(params.id, authenticatedUser.id);
  response.status(200).json({ success: true, data: order });
}
