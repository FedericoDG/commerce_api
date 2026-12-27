export const defaultTestDatabaseUrl =
  'postgresql://commerce:commerce_dev_password@localhost:5432/commerce_api_test?schema=public';

export function resolveTestDatabaseUrl(): string {
  return process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL_TEST ?? defaultTestDatabaseUrl;
}

export const testEnvDefaults: Record<string, string> = {
  NODE_ENV: 'test',
  PORT: '3000',
  JWT_ACCESS_SECRET: 'test-access-secret-that-is-longer-than-thirty-two-characters',
  JWT_ACCESS_EXPIRES_IN: '15m',
  REFRESH_TOKEN_TTL_DAYS: '7',
  APP_CURRENCY: 'USD',
  CORS_ORIGIN: 'http://localhost:3000',
  RATE_LIMIT_WINDOW_MS: '900000',
  RATE_LIMIT_MAX: '100',
  SEED_ADMIN_EMAIL: 'seed-admin@example.com',
  SEED_ADMIN_PASSWORD: 'test-seed-password-123',
};
