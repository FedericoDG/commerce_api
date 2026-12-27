import type { Response } from 'express';
import { getEnv } from '../../config/env.js';

export const REFRESH_TOKEN_COOKIE = 'refresh_token';
export const REFRESH_TOKEN_COOKIE_PATH = '/api/v1/auth';

export function setRefreshTokenCookie(response: Response, token: string, ttlDays: number): void {
  const env = getEnv();

  response.cookie(REFRESH_TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: REFRESH_TOKEN_COOKIE_PATH,
    maxAge: ttlDays * 24 * 60 * 60 * 1000,
  });
}
