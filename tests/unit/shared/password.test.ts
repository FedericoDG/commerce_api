import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../../src/shared/security/password.js';

describe('password hashing with Argon2id', () => {
  it('hashes with Argon2id and never includes the original password', async () => {
    const password = 'CorrectHorseBatteryStaple123!';
    const hash = await hashPassword(password);

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain(password);
    expect(hash.length).toBeGreaterThan(40);
  });

  it('uses a unique salt for every hash of the same password', async () => {
    const password = 'same-password-for-two-hashes';
    const first = await hashPassword(password);
    const second = await hashPassword(password);

    expect(first).not.toBe(second);
  });

  it('verifies the matching password and rejects wrong or malformed hashes', async () => {
    const hash = await hashPassword('another-correct-password-123');

    await expect(verifyPassword(hash, 'another-correct-password-123')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'wrong-password')).resolves.toBe(false);
    await expect(verifyPassword('not-an-argon2-hash', 'whatever')).resolves.toBe(false);
  });
});
