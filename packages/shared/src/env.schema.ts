import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);
const databaseUrl = z.string().min(1).refine((value) => {
  try {
    const url = new URL(value);
    return ['postgres:', 'postgresql:'].includes(url.protocol) && !!url.hostname && url.pathname.length > 1;
  } catch { return false; }
});

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: port.default(3000),
  POSTGRES_USER: z.string().min(1).default('nexus'),
  POSTGRES_PASSWORD: z.string().min(1).default('nexus_dev'),
  POSTGRES_DB: z.string().min(1).default('nexus'),
  POSTGRES_PORT: port.default(5432),
  DATABASE_URL: databaseUrl,
});
export const DatabaseEnvSchema = EnvSchema.pick({ DATABASE_URL: true });
export type Environment = z.infer<typeof EnvSchema>;

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))].sort();
    throw new Error(`Invalid environment configuration: ${fields.join(', ')}`);
  }
  return result.data;
}
export const parseEnvironment = (input: unknown) => parse(EnvSchema, input);
export const parseDatabaseEnvironment = (input: unknown) => parse(DatabaseEnvSchema, input);
