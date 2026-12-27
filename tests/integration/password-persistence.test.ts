import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { verifyPassword } from '../../src/shared/security/password.js';
import { createTestUser } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

describe('password persistence', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('persists only the Argon2id hash and never the plaintext password', async () => {
    const password = 'PersistedSecretPassword123!';
    const user = await createTestUser({ email: 'hash-check@example.com', password });
    const stored = await getPrisma().user.findUniqueOrThrow({ where: { id: user.id } });

    expect(stored.passwordHash).not.toContain(password);
    expect(stored.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(JSON.stringify(stored)).not.toContain(password);
    await expect(verifyPassword(stored.passwordHash, password)).resolves.toBe(true);
    await expect(verifyPassword(stored.passwordHash, 'wrong-password')).resolves.toBe(false);
  });
});
