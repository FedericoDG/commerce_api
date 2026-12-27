import type { RequestHandler } from 'express';
import type { UserRole } from '@prisma/client';
import { AuthorizationError } from '../shared/errors/index.js';
import { getAuthenticatedUser } from './authenticate.js';

export function authorize(...allowedRoles: UserRole[]): RequestHandler {
  return (request, _response, next) => {
    const user = getAuthenticatedUser(request);

    if (!allowedRoles.includes(user.role)) {
      next(new AuthorizationError('Insufficient permissions'));
      return;
    }

    next();
  };
}
