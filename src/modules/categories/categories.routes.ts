import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { paginationQuerySchema } from '../../shared/pagination/index.js';
import {
  createCategoryController,
  getCategoryController,
  listCategoriesController,
  updateCategoryController,
  updateCategoryStatusController,
} from './categories.controller.js';
import {
  categoryIdParamsSchema,
  createCategorySchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
} from './categories.schemas.js';

export const categoriesRouter = Router();

categoriesRouter.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate({ body: createCategorySchema }),
  createCategoryController,
);
categoriesRouter.get(
  '/',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ query: paginationQuerySchema }),
  listCategoriesController,
);
categoriesRouter.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate({ params: categoryIdParamsSchema }),
  getCategoryController,
);
categoriesRouter.patch(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate({ params: categoryIdParamsSchema, body: updateCategorySchema }),
  updateCategoryController,
);
categoriesRouter.patch(
  '/:id/status',
  authenticate,
  authorize('ADMIN'),
  validate({ params: categoryIdParamsSchema, body: updateCategoryStatusSchema }),
  updateCategoryStatusController,
);
