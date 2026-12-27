import jwt, { type SignOptions } from 'jsonwebtoken';
import type { UserRole } from '@prisma/client';
import { getEnv } from '../../config/env.js';
import { AuthenticationError } from '../errors/index.js';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
}

export function signAccessToken(user: { id: string; role: UserRole }): string {
  const env = getEnv();

  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const env = getEnv();

  let payload: string | jwt.JwtPayload;

  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch {
    throw new AuthenticationError('Invalid or expired access token');
  }

  if (typeof payload === 'string') {
    throw new AuthenticationError('Invalid or expired access token');
  }

  const subject: unknown = payload.sub;
  const role: unknown = payload.role;

  if (typeof subject !== 'string' || (role !== 'ADMIN' && role !== 'STAFF')) {
    throw new AuthenticationError('Invalid or expired access token');
  }

  return { sub: subject, role };
}
