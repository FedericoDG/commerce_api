import type { Request, Response } from 'express';
import { getValidated } from '../../middlewares/validate.js';
import { setRefreshTokenCookie } from './auth.cookies.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { loginUser, registerUser } from './auth.service.js';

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
