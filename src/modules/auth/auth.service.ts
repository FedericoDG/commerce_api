import { Prisma } from '@prisma/client';
import { ConflictError, AuthenticationError } from '../../shared/errors/index.js';
import { signAccessToken } from '../../shared/security/jwt.js';
import { hashPassword, verifyPassword } from '../../shared/security/password.js';
import { createUser, findUserByEmail } from '../users/users.repository.js';
import { toPublicUser, type PublicUser } from '../users/users.types.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { issueRefreshToken } from './refresh-token.service.js';

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  refreshTokenTtlDays: number;
  user: PublicUser;
}

export async function registerUser(input: RegisterInput): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  const existingUser = await findUserByEmail(email);

  if (existingUser !== null) {
    throw new ConflictError('Email already registered');
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const user = await createUser({
      name: input.name.trim(),
      email,
      passwordHash,
      role: 'STAFF',
    });

    return toPublicUser(user);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Email already registered');
    }

    throw error;
  }
}

export async function loginUser(input: LoginInput): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();
  const user = await findUserByEmail(email);
  const invalidCredentials = (): AuthenticationError =>
    new AuthenticationError('Invalid email or password', undefined, 'INVALID_CREDENTIALS');

  if (user === null) {
    // Perform a comparable hashing operation so unknown emails are not trivially distinguishable by timing.
    await hashPassword(input.password);
    throw invalidCredentials();
  }

  const passwordMatches = await verifyPassword(user.passwordHash, input.password);

  if (!user.isActive || !passwordMatches) {
    throw invalidCredentials();
  }

  const accessToken = signAccessToken(user);
  const refresh = await issueRefreshToken(user.id);

  return {
    accessToken,
    refreshToken: refresh.token,
    refreshTokenTtlDays: refresh.ttlDays,
    user: toPublicUser(user),
  };
}
