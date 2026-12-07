import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);
export const storageVaultRootSchema = z
  .string()
  .max(1024)
  .refine(
    (value) =>
      value === '' ||
      (!value.includes('\\') &&
        !/\p{Cc}/u.test(value) &&
        value
          .split('/')
          .every(
            (segment) =>
              segment.length > 0 && segment.trim() === segment && !segment.startsWith('.'),
          )),
    { message: 'Vault root must be a canonical relative directory' },
  );
const databaseUrl = z
  .string()
  .min(1)
  .refine((value) => {
    try {
      const url = new URL(value);

      return (
        ['postgres:', 'postgresql:'].includes(url.protocol) &&
        !!url.hostname &&
        url.pathname.length > 1
      );
    } catch {
      return false;
    }
  });

const httpUrl = z
  .string()
  .url()
  .refine(
    (value) => {
      try {
        return ['http:', 'https:'].includes(new URL(value).protocol);
      } catch {
        return false;
      }
    },
    { message: 'HTTP or HTTPS URL required' },
  );

const BaseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: port.default(3000),
  POSTGRES_USER: z.string().min(1).default('nexus'),
  POSTGRES_PASSWORD: z.string().min(1).default('nexus_dev'),
  POSTGRES_DB: z.string().min(1).default('nexus'),
  POSTGRES_PORT: port.default(5432),
  DATABASE_URL: databaseUrl,
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_CALLBACK_URL: httpUrl,
  ALLOWED_EMAILS: z
    .string()
    .transform((value) => value.split(',').map((email) => email.trim().toLowerCase()))
    .pipe(z.array(z.string().email()).min(1)),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z
    .string()
    .default('7d')
    .refine((value) => {
      try {
        jwtDurationSeconds(value);

        return true;
      } catch {
        return false;
      }
    }),
  WEB_APP_URL: httpUrl.optional(),
  MCP_DEFAULT_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.65),
  MCP_DEFAULT_SEARCH_LIMIT: z.coerce.number().int().min(1).max(20).default(10),
  MCP_MAX_SEARCH_LIMIT: z.coerce.number().int().min(1).max(50).default(20),
  MCP_DEFAULT_TIMEZONE: z
    .string()
    .min(1)
    .refine(
      (value) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: value });

          return true;
        } catch {
          return false;
        }
      },
      { message: 'Recognized timezone required' },
    )
    .default('America/Sao_Paulo'),
  GEMINI_API_KEY: z.string().min(1),
  EMBEDDING_MODEL: z.string().min(1).default('gemini-embedding-001'),
  EMBEDDING_DIMENSIONS: z.coerce
    .number()
    .int()
    .refine((v) => v === 768, { message: 'EMBEDDING_DIMENSIONS must match pgvector vector(768)' })
    .default(768),
  INGESTION_MAX_CHUNK_TOKENS: z.coerce.number().int().min(128).max(2048).default(512),
  INGESTION_EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(50),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET_NAME: z.string().min(1),
  R2_ENDPOINT: z.string().url(),
  R2_PRESIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  R2_VAULT_ROOT: storageVaultRootSchema.optional(),
});
export const StorageEnvSchema = BaseEnvSchema.pick({
  R2_ACCOUNT_ID: true,
  R2_ACCESS_KEY_ID: true,
  R2_SECRET_ACCESS_KEY: true,
  R2_BUCKET_NAME: true,
  R2_ENDPOINT: true,
  R2_PRESIGNED_URL_TTL_SECONDS: true,
  R2_VAULT_ROOT: true,
});
export type StorageEnvironment = z.infer<typeof StorageEnvSchema>;
export const DatabaseEnvSchema = BaseEnvSchema.pick({ DATABASE_URL: true });
export const SeedEnvSchema = BaseEnvSchema.pick({ DATABASE_URL: true, ALLOWED_EMAILS: true });
export const EnvSchema = BaseEnvSchema.superRefine((env, ctx) => {
  if (env.MCP_DEFAULT_SEARCH_LIMIT > Math.min(20, env.MCP_MAX_SEARCH_LIMIT))
    ctx.addIssue({
      code: 'custom',
      path: ['MCP_DEFAULT_SEARCH_LIMIT'],
      message: 'Default exceeds effective search maximum',
    });
  if (env.NODE_ENV !== 'production') return;
  for (const field of ['GOOGLE_CALLBACK_URL', 'WEB_APP_URL'] as const) {
    if (env[field]) {
      try {
        if (new URL(env[field]).protocol !== 'https:')
          ctx.addIssue({ code: 'custom', path: [field], message: 'HTTPS required' });
      } catch {
        /* The field URL validator already reports this issue. */
      }
    }
  }
});
export type Environment = z.infer<typeof EnvSchema>;

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))].sort();
    throw new Error(`Invalid environment configuration: ${fields.join(', ')}`);
  }

  return result.data;
}

export const parseStorageEnvironment = (input: unknown) => parse(StorageEnvSchema, input);
export const parseEnvironment = (input: unknown) => parse(EnvSchema, input);
export const parseDatabaseEnvironment = (input: unknown) => parse(DatabaseEnvSchema, input);

export const parseSeedEnvironment = (input: unknown) => parse(SeedEnvSchema, input);
export function jwtDurationSeconds(value: string): number {
  const match = /^([1-9][0-9]*)([smhdw])$/.exec(value);
  if (!match) throw new Error('Invalid JWT_EXPIRES_IN');
  const units: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
  const seconds = Number(match[1]) * units[match[2]];
  if (
    !Number.isSafeInteger(seconds) ||
    seconds <= 0 ||
    !Number.isSafeInteger(Math.floor(Date.now() / 1000) + seconds)
  )
    throw new Error('Invalid JWT_EXPIRES_IN');

  return seconds;
}
