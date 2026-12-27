import { Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  buildPaginationMeta,
  getPaginationWindow,
  type PaginationMeta,
  type PaginationQuery,
} from '../../shared/pagination/index.js';
import { hashPassword } from '../../shared/security/password.js';
import {
  countUsers,
  createUser,
  findUserByEmail,
  findUserById,
  findUsers,
} from './users.repository.js';
import type { CreateUserInput, UpdateUserInput } from './users.schemas.js';
import { toPublicUser, type PublicUser } from './users.types.js';

export interface PaginatedUsers {
  data: PublicUser[];
  meta: PaginationMeta;
}

async function lockActiveAdmins(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "User" WHERE "role" = 'ADMIN' AND "isActive" = true ORDER BY id FOR UPDATE`;
}

async function assertNotLastActiveAdmin(
  tx: Prisma.TransactionClient,
  action: 'deactivate' | 'demote',
): Promise<void> {
  await lockActiveAdmins(tx);
  const activeAdmins = await tx.user.count({ where: { role: 'ADMIN', isActive: true } });

  if (activeAdmins <= 1) {
    const message =
      action === 'deactivate'
        ? 'Cannot deactivate the last active ADMIN'
        : 'Cannot remove the role of the last active ADMIN';
    throw new BusinessRuleError(message, undefined, 'LAST_ADMIN_PROTECTED');
  }
}

export async function createManagedUser(input: CreateUserInput): Promise<PublicUser> {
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
      role: input.role,
    });

    return toPublicUser(user);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Email already registered');
    }

    throw error;
  }
}

export async function listUsers(pagination: PaginationQuery): Promise<PaginatedUsers> {
  const { skip, take } = getPaginationWindow(pagination);
  const [users, total] = await Promise.all([findUsers(skip, take), countUsers()]);

  return {
    data: users.map(toPublicUser),
    meta: buildPaginationMeta(pagination.page, pagination.limit, total),
  };
}

export async function getManagedUser(id: string): Promise<PublicUser> {
  const user = await findUserById(id);

  if (user === null) {
    throw new NotFoundError('User not found', { userId: id });
  }

  return toPublicUser(user);
}

export async function updateManagedUser(id: string, input: UpdateUserInput): Promise<PublicUser> {
  if (Object.keys(input).length === 0) {
    throw new ValidationError({
      issues: [
        {
          source: 'body',
          path: '',
          message: 'At least one field must be provided',
          code: 'custom',
        },
      ],
    });
  }

  const email = input.email?.trim().toLowerCase();
  const passwordHash =
    input.password === undefined ? undefined : await hashPassword(input.password);

  try {
    const updatedUser = await getPrisma().$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id } });

      if (target === null) {
        throw new NotFoundError('User not found', { userId: id });
      }

      if (email !== undefined && email !== target.email) {
        const existing = await tx.user.findUnique({ where: { email } });

        if (existing !== null && existing.id !== id) {
          throw new ConflictError('Email already registered');
        }
      }

      if (
        input.role !== undefined &&
        input.role !== 'ADMIN' &&
        target.role === 'ADMIN' &&
        target.isActive
      ) {
        await assertNotLastActiveAdmin(tx, 'demote');
      }

      return tx.user.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name.trim() }),
          ...(email === undefined ? {} : { email }),
          ...(passwordHash === undefined ? {} : { passwordHash }),
          ...(input.role === undefined ? {} : { role: input.role }),
        },
      });
    });

    return toPublicUser(updatedUser);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Email already registered');
    }

    throw error;
  }
}

export async function updateManagedUserStatus(id: string, isActive: boolean): Promise<PublicUser> {
  const updatedUser = await getPrisma().$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id } });

    if (target === null) {
      throw new NotFoundError('User not found', { userId: id });
    }

    if (!isActive && target.role === 'ADMIN' && target.isActive) {
      await assertNotLastActiveAdmin(tx, 'deactivate');
    }

    return tx.user.update({ where: { id }, data: { isActive } });
  });

  return toPublicUser(updatedUser);
}
