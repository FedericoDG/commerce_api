import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Prisma, User, UserRole } from '@prisma/client';
import { getPrisma } from '../../src/config/database.js';
import { getEnv } from '../../src/config/env.js';
import { hashPassword } from '../../src/shared/security/password.js';

export interface CreateTestUserOptions {
  email?: string;
  name?: string;
  password?: string;
  role?: UserRole;
  isActive?: boolean;
}

let testUserSequence = 0;

export async function createTestUser(options: CreateTestUserOptions = {}): Promise<User> {
  testUserSequence += 1;
  const password = options.password ?? 'TestPassword123!';
  const passwordHash = await hashPassword(password);

  const data: Prisma.UserCreateInput = {
    email: (options.email ?? `test-user-${testUserSequence}@example.com`).toLowerCase(),
    name: options.name ?? `Test User ${testUserSequence}`,
    passwordHash,
    role: options.role ?? 'STAFF',
    isActive: options.isActive ?? true,
  };

  return getPrisma().user.create({ data });
}

export interface TestAccessTokenOptions {
  expiresIn?: SignOptions['expiresIn'];
}

export function getTestAccessToken(
  user: Pick<User, 'id' | 'role'>,
  options: TestAccessTokenOptions = {},
): string {
  const env = getEnv();
  const expiresIn = options.expiresIn ?? (env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn']);

  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_ACCESS_SECRET, {
    expiresIn,
  });
}
