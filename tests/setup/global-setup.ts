import { execFileSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { resolveTestDatabaseUrl } from './test-env.js';

const TEST_DATABASE_NAME_PATTERN = /^[A-Za-z0-9_]+_test$/;

export default async function globalSetup(): Promise<void> {
  const testDatabaseUrl = resolveTestDatabaseUrl();
  const parsedUrl = new URL(testDatabaseUrl);
  const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ''));

  if (!TEST_DATABASE_NAME_PATTERN.test(databaseName)) {
    throw new Error(
      `Refusing to reset database "${databaseName}": test database name must contain only letters, digits and underscores and end with _test`,
    );
  }

  const maintenanceUrl = new URL(testDatabaseUrl);
  maintenanceUrl.pathname = '/postgres';
  maintenanceUrl.search = '';

  const adminClient = new PrismaClient({ datasourceUrl: maintenanceUrl.toString() });

  try {
    const existing = await adminClient.$queryRaw<{ datname: string }[]>`
      SELECT datname FROM pg_database WHERE datname = ${databaseName}
    `;

    if (existing.length === 0) {
      await adminClient.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    }
  } finally {
    await adminClient.$disconnect();
  }

  execFileSync('npx', ['prisma', 'migrate', 'reset', '--force', '--skip-seed', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    stdio: 'pipe',
  });
}
