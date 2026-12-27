import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '@prisma/client';
import { findUserById } from '../modules/users/users.repository.js';
import { AuthenticationError } from '../shared/errors/index.js';
import { verifyAccessToken } from '../shared/security/jwt.js';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

const authenticatedUsers = new WeakMap<Request, AuthenticatedUser>();

export function getAuthenticatedUser(request: Request): AuthenticatedUser {
  const user = authenticatedUsers.get(request);

  if (user === undefined) {
    throw new AuthenticationError('Authentication required');
  }

  return user;
}

export const authenticate: RequestHandler = async (
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authorizationHeader = request.headers.authorization;

    if (typeof authorizationHeader !== 'string' || !authorizationHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('Authentication required');
    }

    const token = authorizationHeader.slice('Bearer '.length).trim();

    if (token.length === 0) {
      throw new AuthenticationError('Authentication required');
    }

    const payload = verifyAccessToken(token);
    const user = await findUserById(payload.sub);

    if (user === null || !user.isActive) {
      throw new AuthenticationError('Invalid or expired access token');
    }

    authenticatedUsers.set(request, {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
    });

    next();
  } catch (error) {
    next(error);
  }
};
