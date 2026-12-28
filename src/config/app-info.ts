import { createRequire } from 'node:module';

interface PackageMetadata {
  version?: string;
}

const require = createRequire(import.meta.url);
const packageMetadata = require('../../package.json') as PackageMetadata;

export const APP_INFO = {
  name: 'Commerce API',
  version: packageMetadata.version ?? '0.0.0',
  apiVersion: 'v1',
  documentation: '/api/docs',
  openapi: '/api/docs.json',
  health: '/health',
  readiness: '/health/ready',
} as const;
