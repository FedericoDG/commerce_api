import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { User } from '@prisma/client';
import { getPrisma } from '../../config/database.js';
import { getEnv } from '../../config/env.js';
import { AuthenticationError } from '../../shared/errors/index.js';
import { signAccessToken } from '../../shared/security/jwt.js';
import { toPublicUser, type PublicUser } from '../users/users.types.js';

export interface RefreshRotationResult {
  accessToken: string;
  refreshToken: string;
  refreshTokenTtlDays: number;
  user: PublicUser;
}

type RotationOutcome =
  | { status: 'rotated'; token: string; ttlDays: number; user: User }
  | { status: 'invalid' | 'expired' }
  | { status: 'revoked'; familyId: string };

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function refreshExpiry(ttlDays: number, from: Date = new Date()): Date {
  return new Date(from.getTime() + ttlDays * 24 * 60 * 60 * 1000);
}

export async function issueRefreshToken(
  userId: string,
): Promise<{ token: string; ttlDays: number }> {
  const env = getEnv();
  const token = randomBytes(48).toString('base64url');

  await getPrisma().refreshToken.create({
    data: {
      userId,
      tokenHash: hashRefreshToken(token),
      familyId: randomUUID(),
      expiresAt: refreshExpiry(env.REFRESH_TOKEN_TTL_DAYS),
    },
  });

  return { token, ttlDays: env.REFRESH_TOKEN_TTL_DAYS };
}

export async function revokeRefreshToken(rawToken: string, userId: string): Promise<void> {
  const tokenHash = hashRefreshToken(rawToken);

  await getPrisma().refreshToken.updateMany({
    where: { tokenHash, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

async function revokeFamily(familyId: string): Promise<void> {
  await getPrisma().refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function rotateRefreshToken(rawToken: string): Promise<RefreshRotationResult> {
  const env = getEnv();
  const now = new Date();
  const tokenHash = hashRefreshToken(rawToken);

  const outcome = await getPrisma().$transaction(async (tx): Promise<RotationOutcome> => {
    const current = await tx.refreshToken.findFirst({ where: { tokenHash } });

    if (current === null) {
      return { status: 'invalid' };
    }

    if (current.revokedAt !== null) {
      return { status: 'revoked', familyId: current.familyId };
    }

    if (current.expiresAt <= now) {
      return { status: 'expired' };
    }

    const user = await tx.user.findUnique({ where: { id: current.userId } });

    if (user === null || !user.isActive) {
      return { status: 'revoked', familyId: current.familyId };
    }

    const newRawToken = randomBytes(48).toString('base64url');
    const created = await tx.refreshToken.create({
      data: {
        userId: current.userId,
        tokenHash: hashRefreshToken(newRawToken),
        familyId: current.familyId,
        expiresAt: refreshExpiry(env.REFRESH_TOKEN_TTL_DAYS, now),
      },
    });

    const claimed = await tx.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: now, replacedByTokenId: created.id },
    });

    if (claimed.count === 0) {
      await tx.refreshToken.update({ where: { id: created.id }, data: { revokedAt: now } });
      return { status: 'revoked', familyId: current.familyId };
    }

    return { status: 'rotated', token: newRawToken, ttlDays: env.REFRESH_TOKEN_TTL_DAYS, user };
  });

  if (outcome.status === 'rotated') {
    return {
      accessToken: signAccessToken(outcome.user),
      refreshToken: outcome.token,
      refreshTokenTtlDays: outcome.ttlDays,
      user: toPublicUser(outcome.user),
    };
  }

  if (outcome.status === 'revoked') {
    await revokeFamily(outcome.familyId);
  }

  throw new AuthenticationError('Invalid or expired refresh token');
}
