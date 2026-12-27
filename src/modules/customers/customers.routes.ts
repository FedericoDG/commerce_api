import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { paginationQuerySchema } from '../../shared/pagination/index.js';
import {
  createCustomerController,
  getCustomerController,
  listCustomersController,
  updateCustomerController,
} from './customers.controller.js';
import {
  createCustomerSchema,
  customerIdParamsSchema,
  updateCustomerSchema,
} from './customers.schemas.js';

export const customersRouter = Router();

customersRouter.use(authenticate, authorize('ADMIN', 'STAFF'));

customersRouter.post('/', validate({ body: createCustomerSchema }), createCustomerController);
customersRouter.get('/', validate({ query: paginationQuerySchema }), listCustomersController);
customersRouter.get('/:id', validate({ params: customerIdParamsSchema }), getCustomerController);
customersRouter.patch(
  '/:id',
  validate({ params: customerIdParamsSchema, body: updateCustomerSchema }),
  updateCustomerController,
);
