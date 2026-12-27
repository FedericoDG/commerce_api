import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import {
  createProductController,
  getProductController,
  listProductsController,
  updateProductController,
  updateProductStatusController,
} from './products.controller.js';
import {
  createProductSchema,
  productIdParamsSchema,
  productListQuerySchema,
  updateProductSchema,
  updateProductStatusSchema,
} from './products.schemas.js';

export const productsRouter = Router();

productsRouter.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate({ body: createProductSchema }),
  createProductController,
);
productsRouter.get(
  '/',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ query: productListQuerySchema }),
  listProductsController,
);
productsRouter.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ params: productIdParamsSchema }),
  getProductController,
);
productsRouter.patch(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate({ params: productIdParamsSchema, body: updateProductSchema }),
  updateProductController,
);
productsRouter.patch(
  '/:id/status',
  authenticate,
  authorize('ADMIN'),
  validate({ params: productIdParamsSchema, body: updateProductStatusSchema }),
  updateProductStatusController,
);
