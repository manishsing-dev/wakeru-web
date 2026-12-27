import { z } from 'zod';
import { assertTestApiTarget } from './qa';

assertTestApiTarget();

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  WAKERU_API_BASE_URL: z.string().url(),
  WAKERU_BFF_SECRET: z.string().min(32).optional(),
  AUTH_SECRET: z.string().min(32).optional(),
});

const parsedServerEnv = serverEnvSchema.parse({
  NODE_ENV: process.env.NODE_ENV,
  WAKERU_API_BASE_URL:
    process.env.WAKERU_API_BASE_URL ||
    'https://wakeru.onrender.com/api/v1',
  WAKERU_BFF_SECRET: process.env.WAKERU_BFF_SECRET || undefined,
  AUTH_SECRET: process.env.AUTH_SECRET || undefined,
});

export const serverEnv = parsedServerEnv;

export function getBffSigningSecret(): string {
  const secret = serverEnv.WAKERU_BFF_SECRET || serverEnv.AUTH_SECRET;
  if (!secret) {
    throw new Error('Set WAKERU_BFF_SECRET or AUTH_SECRET before using signed session tokens.');
  }
  return secret;
}
