import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import { getEnv } from '../../config/env.js';

export function createAuthRateLimiter(): RateLimitRequestHandler {
  const env = getEnv();

  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests',
        },
      });
    },
  });
}
