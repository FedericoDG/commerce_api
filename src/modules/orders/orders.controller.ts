import type { Request, Response } from 'express';
import { getAuthenticatedUser } from '../../middlewares/authenticate.js';
import { getValidated } from '../../middlewares/validate.js';
import type { CreateOrderInput } from './orders.schemas.js';
import { createManagedOrder } from './orders.service.js';

export async function createOrderController(request: Request, response: Response): Promise<void> {
  const body = getValidated<CreateOrderInput>(request).body;

  if (body === undefined) {
    throw new Error('Create order body validation did not run');
  }

  const authenticatedUser = getAuthenticatedUser(request);
  const order = await createManagedOrder(body, authenticatedUser.id);
  response.status(201).json({ success: true, data: order });
}
