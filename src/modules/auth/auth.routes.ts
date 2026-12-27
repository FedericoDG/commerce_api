import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorize } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { loginController, refreshController, registerController } from './auth.controller.js';
import { loginSchema, registerSchema } from './auth.schemas.js';

export const authRouter = Router();

authRouter.post(
  '/register',
  authenticate,
  authorize('ADMIN'),
  validate({ body: registerSchema }),
  registerController,
);

authRouter.post('/login', validate({ body: loginSchema }), loginController);
authRouter.post('/refresh', refreshController);
