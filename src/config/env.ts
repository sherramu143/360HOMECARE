import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4360),
  DATABASE_URL: z.string().min(1).optional(),
  PGSSL: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  JWT_SECRET: z.string().optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  PAYOUT_ENCRYPTION_KEY: z.string().optional(),
  CASHFREE_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  CASHFREE_APP_ID: z.string().optional(),
  CASHFREE_SECRET_KEY: z.string().optional(),
  CASHFREE_PAYOUT_CLIENT_ID: z.string().optional(),
  CASHFREE_PAYOUT_CLIENT_SECRET: z.string().optional(),
  CASHFREE_PAYOUT_SIMULATION: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  ADMIN_PHONES: z.string().optional().default(''),
  CORS_ORIGIN: z.string().optional().default(''),
  UPLOADS_DIR: z.string().optional().default('./uploads'),
  PGLITE_DATA_DIR: z.string().optional().default('./data/pgdata'),
  AWS_REGION: z.string().optional(),
  AWS_S3_BUCKET: z.string().optional(),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function loadEnv(): EnvConfig {
  const parsed = envSchema.parse(process.env);
  if (parsed.NODE_ENV === 'production') {
    if (!parsed.DATABASE_URL) {
      throw new Error('DATABASE_URL must be set in production');
    }
    if (!parsed.JWT_SECRET || parsed.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be set (>= 32 chars) in production');
    }
    if (!parsed.PAYMENT_WEBHOOK_SECRET || parsed.PAYMENT_WEBHOOK_SECRET.length < 24) {
      throw new Error('PAYMENT_WEBHOOK_SECRET must be set (>= 24 chars) in production');
    }
  }
  return parsed;
}

export function resolveUploadsDir(uploadsDir = process.env.UPLOADS_DIR ?? './uploads'): string {
  return path.resolve(process.cwd(), uploadsDir);
}
