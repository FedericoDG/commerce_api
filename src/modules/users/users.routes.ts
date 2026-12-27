import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { paginationQuerySchema } from '../../shared/pagination/index.js';
import {
  createUserController,
  getUserController,
  listUsersController,
  updateUserController,
  updateUserStatusController,
} from './users.controller.js';
import {
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  userIdParamsSchema,
} from './users.schemas.js';

export const usersRouter = Router();

usersRouter.use(authenticate, authorize('ADMIN'));

usersRouter.post('/', validate({ body: createUserSchema }), createUserController);
usersRouter.get('/', validate({ query: paginationQuerySchema }), listUsersController);
usersRouter.get('/:id', validate({ params: userIdParamsSchema }), getUserController);
usersRouter.patch(
  '/:id',
  validate({ params: userIdParamsSchema, body: updateUserSchema }),
  updateUserController,
);
usersRouter.patch(
  '/:id/status',
  validate({ params: userIdParamsSchema, body: updateUserStatusSchema }),
  updateUserStatusController,
);
