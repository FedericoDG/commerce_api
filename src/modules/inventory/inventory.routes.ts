import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { paginationQuerySchema } from '../../shared/pagination/index.js';
import {
  createMovementController,
  getInventoryController,
  getMovementController,
  listInventoryController,
  listMovementsController,
} from './inventory.controller.js';
import {
  createMovementSchema,
  inventoryProductParamsSchema,
  listMovementsQuerySchema,
  movementIdParamsSchema,
} from './inventory.schemas.js';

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
  '/movements',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ query: listMovementsQuerySchema }),
  listMovementsController,
);

inventoryRouter.get(
  '/movements/:id',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ params: movementIdParamsSchema }),
  getMovementController,
);

inventoryRouter.get(
  '/:productId',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ params: inventoryProductParamsSchema }),
  getInventoryController,
);
