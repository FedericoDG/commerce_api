import jwt from 'jsonwebtoken';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { getEnv } from '../../src/config/env.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

describe('isolated test database infrastructure', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('connects, creates records and cleans the database deterministically', async () => {
    const user = await createTestUser({ role: 'ADMIN' });

    expect(user.email).toBe('test-user-1@example.com');
    await expect(getPrisma().user.count()).resolves.toBe(1);

    await resetDatabase();
    await expect(getPrisma().user.count()).resolves.toBe(0);
  });

  it('issues test access tokens signed with the configured secret', async () => {
    const user = await createTestUser();
    const token = getTestAccessToken(user);
    const payload = jwt.verify(token, getEnv().JWT_ACCESS_SECRET);

    expect(payload).toMatchObject({ sub: user.id, role: 'STAFF' });
  });
});
