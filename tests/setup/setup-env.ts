import { resolveTestDatabaseUrl, testEnvDefaults } from './test-env.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = resolveTestDatabaseUrl();

for (const [key, value] of Object.entries(testEnvDefaults)) {
  if (process.env[key] === undefined || process.env[key] === '') {
    process.env[key] = value;
  }
}
