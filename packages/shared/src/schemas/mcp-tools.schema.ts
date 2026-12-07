import { z } from 'zod';
import { docTypeSchema } from './note.schema';

export const mcpDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) => {
      const [year, month, day] = value.split('-').map(Number);
      if (year < 1 || year > 9999 || month < 1 || month > 12) return false;
      const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
      const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

      return day >= 1 && day <= days[month - 1];
    },
    { message: 'A valid Gregorian date is required' },
  );
const environment = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .transform((value) => value.toLowerCase());
const project = z.string().trim().min(1).max(100);
const text = z.string().min(1);
export const searchMemoryInputSchema = z.strictObject({
  query: z.string().trim().min(2).max(1000),
  environment: environment.optional(),
  project: project.optional(),
  docType: docTypeSchema.optional(),
  limit: z.number().int().min(1).max(20).optional(),
  minSimilarity: z.number().min(0).max(1).optional(),
});
export const searchMemoryMatchSchema = z.strictObject({
  documentId: z.uuid(),
  title: text,
  r2Key: text,
  environment: text,
  project: z.string().nullable(),
  docType: docTypeSchema,
  docDate: mcpDateSchema.nullable(),
  headingPath: z.string().nullable(),
  content: text,
  similarity: z.number().min(0).max(1),
});
export const searchMemoryResultSchema = z
  .strictObject({
    count: z.number().int().min(0).max(20),
    matches: z.array(searchMemoryMatchSchema).max(20),
  })
  .refine((value) => value.count === value.matches.length, {
    message: 'count must equal matches.length',
  });
export const logWorkInputSchema = z.strictObject({
  summary: z.string().trim().min(3).max(8000),
  environment,
  project: project.optional(),
  date: mcpDateSchema.optional(),
  tags: z.array(z.string().trim().min(1)).max(20).optional(),
});
export const logWorkResultSchema = z.strictObject({
  r2Key: text,
  relativePath: text,
  date: mcpDateSchema,
  environment: text,
  project: z.string().nullable(),
  createdNewFile: z.boolean(),
  indexedChunks: z.number().int().nonnegative(),
});
export const listProjectsInputSchema = z.strictObject({ environment: environment.optional() });
export const projectSummarySchema = z.strictObject({
  environment: text,
  project: text,
  documentCount: z.number().int().positive(),
  lastUpdatedAt: z.iso.datetime(),
});
export const listProjectsResultSchema = z.strictObject({
  allowedEnvironments: z
    .array(text)
    .min(1)
    .refine((values) => new Set(values).size === values.length),
  projects: z.array(projectSummarySchema),
});
export const mcpToolErrorPayloadSchema = z.strictObject({
  error: z.strictObject({
    code: z.enum([
      'INVALID_INPUT',
      'PERMISSION_DENIED',
      'ENVIRONMENT_NOT_ALLOWED',
      'DAILY_LOG_BUSY',
      'DAILY_LOCK_LOST',
      'DAILY_LOG_CONFLICT',
      'DAILY_NOTE_INVALID',
      'STORAGE_UNAVAILABLE',
      'WRITE_OUTCOME_UNKNOWN',
      'INDEXING_FAILED',
      'SEARCH_UNAVAILABLE',
      'PROJECTS_UNAVAILABLE',
      'INTERNAL_ERROR',
    ]),
    message: text,
    stage: z.enum([
      'validation',
      'authorization',
      'lock',
      'read',
      'write',
      'ingestion',
      'search',
      'projects',
      'output',
      'internal',
    ]),
    retryable: z.boolean(),
    saved: z.boolean().nullable().optional(),
    indexed: z.boolean().optional(),
    r2Key: text.optional(),
    relativePath: text.optional(),
  }),
});
export type SearchMemoryInput = z.infer<typeof searchMemoryInputSchema>;
export type SearchMemoryMatch = z.infer<typeof searchMemoryMatchSchema>;
export type SearchMemoryResult = z.infer<typeof searchMemoryResultSchema>;
export type LogWorkInput = z.infer<typeof logWorkInputSchema>;
export type LogWorkResult = z.infer<typeof logWorkResultSchema>;
export type ListProjectsInput = z.infer<typeof listProjectsInputSchema>;
export type ProjectSummary = z.infer<typeof projectSummarySchema>;
export type ListProjectsResult = z.infer<typeof listProjectsResultSchema>;
export type McpToolErrorPayload = z.infer<typeof mcpToolErrorPayloadSchema>;
