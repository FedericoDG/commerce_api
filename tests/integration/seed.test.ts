import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSeed, parseSeedEnv } from '../../prisma/seed.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { verifyPassword } from '../../src/shared/security/password.js';
import { resetDatabase } from '../helpers/database.js';

const SEED_EMAIL = 'SeedAdmin@Example.com';
const SEED_PASSWORD = 'SeedPassword123!';

describe('development seed', () => {
  beforeEach(async () => {
    await resetDatabase();
    vi.stubEnv('SEED_ADMIN_EMAIL', SEED_EMAIL);
    vi.stubEnv('SEED_ADMIN_PASSWORD', SEED_PASSWORD);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await disconnectDatabase();
  });

  it('creates a secure ADMIN and reproducible demo data that can be re-run without duplicates', async () => {
    const prisma = getPrisma();
    await runSeed(prisma);

    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: 'seedadmin@example.com' },
    });
    expect(admin).toMatchObject({ role: 'ADMIN', isActive: true, name: 'Development Admin' });
    expect(admin.passwordHash).not.toContain(SEED_PASSWORD);
    await expect(verifyPassword(admin.passwordHash, SEED_PASSWORD)).resolves.toBe(true);

    const firstCounts = {
      users: await prisma.user.count(),
      categories: await prisma.category.count(),
      products: await prisma.product.count(),
      customers: await prisma.customer.count(),
      movements: await prisma.inventoryMovement.count(),
    };
    expect(firstCounts).toEqual({
      users: 1,
      categories: 1,
      products: 1,
      customers: 1,
      movements: 1,
    });

    const category = await prisma.category.findUniqueOrThrow({
      where: { normalizedName: 'demo category' },
    });
    const product = await prisma.product.findUniqueOrThrow({
      where: { sku: 'DEMO-001' },
    });
    const movement = await prisma.inventoryMovement.findFirstOrThrow();
    expect(category).toMatchObject({ name: 'Demo Category', isActive: true });
    expect(product).toMatchObject({
      name: 'Demo Product',
      stock: 25,
      isActive: true,
      categoryId: category.id,
    });
    expect(product.price.toFixed(2)).toBe('19.90');
    expect(movement).toMatchObject({
      productId: product.id,
      userId: admin.id,
      type: 'ENTRY',
      quantity: 25,
      stockBefore: 0,
      stockAfter: 25,
      reason: 'Seed initial stock',
    });

    await runSeed(prisma);

    const secondCounts = {
      users: await prisma.user.count(),
      categories: await prisma.category.count(),
      products: await prisma.product.count(),
      customers: await prisma.customer.count(),
      movements: await prisma.inventoryMovement.count(),
    };
    expect(secondCounts).toEqual(firstCounts);
    const productAfterSecondRun = await prisma.product.findUniqueOrThrow({
      where: { id: product.id },
    });
    expect(productAfterSecondRun.stock).toBe(25);
    const adminAfterSecondRun = await prisma.user.findUniqueOrThrow({
      where: { email: 'seedadmin@example.com' },
    });
    expect(adminAfterSecondRun.id).toBe(admin.id);
  });

  it('requires explicit seed admin credentials without insecure defaults', () => {
    expect(() => parseSeedEnv({})).toThrow(/Invalid seed environment configuration/);
    expect(() => parseSeedEnv({})).toThrow(/SEED_ADMIN_EMAIL/);
    expect(() =>
      parseSeedEnv({ SEED_ADMIN_EMAIL: 'not-an-email', SEED_ADMIN_PASSWORD: 'short' }),
    ).toThrow(/SEED_ADMIN_PASSWORD/);
    expect(() =>
      parseSeedEnv({ SEED_ADMIN_EMAIL: 'admin@example.com', SEED_ADMIN_PASSWORD: 'short' }),
    ).toThrow(/SEED_ADMIN_PASSWORD must be at least 12 characters long/);
  });
});
