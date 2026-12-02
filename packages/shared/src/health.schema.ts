import { z } from 'zod';

export function isSupportedPgvectorVersion(version: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false;
  const parts = version.split('.').map(Number);
  if (!parts.every(Number.isSafeInteger)) return false;

  return parts[0] > 0 || parts[1] >= 8;
}

export const HealthSuccessSchema = z.strictObject({
  status: z.literal('ok'),
  database: z.literal('connected'),
  pgvectorVersion: z.string().refine(isSupportedPgvectorVersion),
});

export const HEALTH_FAILURES = {
  DATABASE_UNAVAILABLE: {
    status: 'error',
    database: 'disconnected',
    pgvectorVersion: null,
    reason: 'DATABASE_UNAVAILABLE',
    message: 'Database unavailable',
  },
  PGVECTOR_MISSING: {
    status: 'error',
    database: 'connected',
    pgvectorVersion: null,
    reason: 'PGVECTOR_MISSING',
    message: 'pgvector extension is not installed',
  },
} as const;

const unavailable = z.strictObject({
  status: z.literal('error'),
  database: z.literal('disconnected'),
  pgvectorVersion: z.null(),
  reason: z.literal('DATABASE_UNAVAILABLE'),
  message: z.literal('Database unavailable'),
});
const missing = z.strictObject({
  status: z.literal('error'),
  database: z.literal('connected'),
  pgvectorVersion: z.null(),
  reason: z.literal('PGVECTOR_MISSING'),
  message: z.literal('pgvector extension is not installed'),
});
const unsupported = z.strictObject({
  status: z.literal('error'),
  database: z.literal('connected'),
  pgvectorVersion: z.string(),
  reason: z.literal('PGVECTOR_UNSUPPORTED'),
  message: z.literal('pgvector version is unsupported'),
});
export const HealthResponseSchema = z.union([
  HealthSuccessSchema,
  unavailable,
  missing,
  unsupported,
]);
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
