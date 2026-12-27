import type { Request, Response } from 'express';
import { getAuthenticatedUser } from '../../middlewares/authenticate.js';
import { getValidated } from '../../middlewares/validate.js';
import { AuthenticationError } from '../../shared/errors/index.js';
import { findUserById } from '../users/users.repository.js';
import { toPublicUser } from '../users/users.types.js';
import {
  clearRefreshTokenCookie,
  getRefreshTokenFromRequest,
  setRefreshTokenCookie,
} from './auth.cookies.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { loginUser, registerUser } from './auth.service.js';
import { revokeRefreshToken, rotateRefreshToken } from './refresh-token.service.js';

export async function registerController(request: Request, response: Response): Promise<void> {
  const body = getValidated<RegisterInput>(request).body;

  if (body === undefined) {
    throw new Error('Register request validation did not run');
  }

  const user = await registerUser(body);
  response.status(201).json({ success: true, data: user });
}

export async function loginController(request: Request, response: Response): Promise<void> {
  const body = getValidated<LoginInput>(request).body;

  if (body === undefined) {
    throw new Error('Login request validation did not run');
  }

  const result = await loginUser(body);
  setRefreshTokenCookie(response, result.refreshToken, result.refreshTokenTtlDays);

  response.status(200).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      user: result.user,
    },
  });
}

export async function refreshController(request: Request, response: Response): Promise<void> {
  const rawToken = getRefreshTokenFromRequest(request);

  if (rawToken === undefined) {
    throw new AuthenticationError('Invalid or expired refresh token');
  }

  const result = await rotateRefreshToken(rawToken);
  setRefreshTokenCookie(response, result.refreshToken, result.refreshTokenTtlDays);

  response.status(200).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      user: result.user,
    },
  });
}

export async function logoutController(request: Request, response: Response): Promise<void> {
  const authenticatedUser = getAuthenticatedUser(request);
  const rawToken = getRefreshTokenFromRequest(request);

  if (rawToken !== undefined) {
    await revokeRefreshToken(rawToken, authenticatedUser.id);
  }

  clearRefreshTokenCookie(response);
  response.status(204).end();
}

export async function meController(request: Request, response: Response): Promise<void> {
  const authenticatedUser = getAuthenticatedUser(request);
  const user = await findUserById(authenticatedUser.id);

  if (user === null) {
    throw new AuthenticationError('Authentication required');
  }

  response.status(200).json({ success: true, data: toPublicUser(user) });
}
