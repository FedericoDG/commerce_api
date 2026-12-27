import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { createOrderController } from './orders.controller.js';
import { createOrderSchema } from './orders.schemas.js';

export const ordersRouter = Router();

ordersRouter.post(
  '/',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ body: createOrderSchema }),
  createOrderController,
);
