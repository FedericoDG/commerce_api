import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { getEnv } from './config/env.js';
import { APP_INFO } from './config/app-info.js';
import { openApiDocument } from './docs/openapi.js';
import { checkDatabaseConnection } from './config/database.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { categoriesRouter } from './modules/categories/categories.routes.js';
import { customersRouter } from './modules/customers/customers.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { ordersRouter } from './modules/orders/orders.routes.js';
import { productsRouter } from './modules/products/products.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFoundHandler } from './middlewares/not-found.js';
import { createAuthRateLimiter } from './shared/security/rate-limit.js';

const JSON_BODY_LIMIT = '100kb';

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.includes('*') ? '*' : env.CORS_ORIGIN,
      credentials: !env.CORS_ORIGIN.includes('*'),
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use('/api/v1/auth', createAuthRateLimiter());
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/categories', categoriesRouter);
  app.use('/api/v1/products', productsRouter);
  app.use('/api/v1/inventory', inventoryRouter);
  app.use('/api/v1/customers', customersRouter);
  app.use('/api/v1/orders', ordersRouter);

  app.get('/', (_request, response) => {
    response.status(200).json({ success: true, data: APP_INFO });
  });

  app.get('/api/docs.json', (_request, response) => {
    response.status(200).json(openApiDocument);
  });
  app.use(
    '/api/docs',
    (_request: Request, response: Response, next: NextFunction) => {
      response.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'",
      );
      next();
    },
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument),
  );

  app.get('/health', (_request, response) => {
    response.status(200).json({
      success: true,
      data: { status: 'ok' },
    });
  });

  app.get('/health/ready', async (_request, response) => {
    const databaseReady = await checkDatabaseConnection();

    if (!databaseReady) {
      response.status(503).json({
        success: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database connection is not available',
        },
      });
      return;
    }

    response.status(200).json({
      success: true,
      data: { status: 'ready' },
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
