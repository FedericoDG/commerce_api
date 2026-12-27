import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const allowedCurrencies = new Set<string>(Intl.supportedValuesOf('currency'));
const durationPattern = /^[1-9]\d*(s|m|h|d)$/;
const postgresProtocolPattern = /^postgres(ql)?:\/\//;

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const databaseUrlSchema = z
  .string()
  .min(1, 'DATABASE_URL is required')
  .superRefine((value, ctx) => {
    if (!postgresProtocolPattern.test(value)) {
      ctx.addIssue({
        code: 'custom',
        message: 'DATABASE_URL must use the postgres:// or postgresql:// protocol',
      });
      return;
    }

    try {
      new URL(value);
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'DATABASE_URL must be a valid URL',
      });
    }
  });

const isValidHttpOrigin = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const corsOriginSchema = z
  .string()
  .min(1, 'CORS_ORIGIN is required')
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  )
  .refine((origins) => origins.length > 0, 'CORS_ORIGIN must contain at least one origin')
  .refine(
    (origins) => origins.every((origin) => origin === '*' || isValidHttpOrigin(origin)),
    'CORS_ORIGIN must be a comma-separated list of http/https origins or *',
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: databaseUrlSchema,
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters long'),
    JWT_ACCESS_EXPIRES_IN: z
      .string()
      .regex(durationPattern, 'JWT_ACCESS_EXPIRES_IN must be a duration like 15m, 1h or 7d')
      .default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(7),
    APP_CURRENCY: z
      .string()
      .trim()
      .toUpperCase()
      .refine((code) => allowedCurrencies.has(code), 'APP_CURRENCY must be a valid ISO 4217 code'),
    CORS_ORIGIN: corsOriginSchema,
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(100),
    SEED_ADMIN_EMAIL: z.preprocess(emptyToUndefined, z.email().optional()),
    SEED_ADMIN_PASSWORD: z.preprocess(
      emptyToUndefined,
      z.string().min(12, 'SEED_ADMIN_PASSWORD must be at least 12 characters long').optional(),
    ),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && value.CORS_ORIGIN.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN cannot contain * in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const key = issue.path.length > 0 ? issue.path.join('.') : 'environment';
        return `${key}: ${issue.message}`;
      })
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return result.data;
}

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (cachedEnv === null) {
    loadDotenv({ quiet: true });
    cachedEnv = parseEnv(process.env);
  }

  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
