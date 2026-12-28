import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import {
  cancelOrderController,
  completeOrderController,
  confirmOrderController,
  createOrderController,
  getOrderController,
  listOrdersController,
} from './orders.controller.js';
import { createOrderSchema, listOrdersQuerySchema, orderIdParamsSchema } from './orders.schemas.js';

export const ordersRouter = Router();

ordersRouter.post(
  '/',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ body: createOrderSchema }),
  createOrderController,
);

ordersRouter.get(
  '/',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ query: listOrdersQuerySchema }),
  listOrdersController,
);

ordersRouter.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ params: orderIdParamsSchema }),
  getOrderController,
);

ordersRouter.post(
  '/:id/confirm',
  authenticate,
  authorize('ADMIN'),
  validate({ params: orderIdParamsSchema }),
  confirmOrderController,
);

ordersRouter.post(
  '/:id/complete',
  authenticate,
  authorize('ADMIN'),
  validate({ params: orderIdParamsSchema }),
  completeOrderController,
);

ordersRouter.post(
  '/:id/cancel',
  authenticate,
  authorize('ADMIN'),
  validate({ params: orderIdParamsSchema }),
  cancelOrderController,
);
