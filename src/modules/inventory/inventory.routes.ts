import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { paginationQuerySchema } from '../../shared/pagination/index.js';
import {
  createMovementController,
  getInventoryController,
  listInventoryController,
} from './inventory.controller.js';
import { createMovementSchema, inventoryProductParamsSchema } from './inventory.schemas.js';

export const inventoryRouter = Router();

inventoryRouter.get(
  '/',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ query: paginationQuerySchema }),
  listInventoryController,
);

inventoryRouter.post(
  '/movements',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ body: createMovementSchema }),
  createMovementController,
);

inventoryRouter.get(
  '/:productId',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ params: inventoryProductParamsSchema }),
  getInventoryController,
);
