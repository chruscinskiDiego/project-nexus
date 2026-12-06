import { z } from 'zod-genkit';
import { DOC_TYPES, DOCUMENT_STATUSES } from '../constants';

export const syncFileRequestSchema = z.object({
  relativePath: z.string().trim().min(1),
  force: z.boolean().optional().default(false),
});
export type SyncFileRequest = z.infer<typeof syncFileRequestSchema>;
export const syncAllRequestSchema = z.object({
  prefix: z.string().trim().optional(),
  force: z.boolean().optional().default(false),
});
export type SyncAllRequest = z.infer<typeof syncAllRequestSchema>;
export const ingestDocumentInputSchema = syncFileRequestSchema.extend({
  userId: z.string().uuid(),
});
export type IngestDocumentInput = z.infer<typeof ingestDocumentInputSchema>;
export const ingestionActionSchema = z.enum(['indexed', 'skipped', 'ignored', 'failed']);
export type IngestionAction = z.infer<typeof ingestionActionSchema>;
const count = z.number().int().nonnegative();
export const ingestionResultSchema = z
  .object({
    r2Key: z.string(),
    documentId: z.string().uuid().nullable(),
    action: ingestionActionSchema,
    reason: z.string().optional(),
    totalChunks: count,
    reusedChunks: count,
    embeddedChunks: count,
    durationMs: count,
  })
  .superRefine((v, ctx) => {
    const invalid = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (
      v.action === 'indexed' &&
      (v.documentId === null || v.totalChunks !== v.reusedChunks + v.embeddedChunks)
    )
      invalid('Invalid indexed result');
    if (v.action !== 'indexed' && (v.reusedChunks !== 0 || v.embeddedChunks !== 0))
      invalid('No chunks published');
    if (v.action === 'skipped' && (v.documentId === null || v.reason !== 'content_hash_unchanged'))
      invalid('Invalid skipped result');
    if (v.action === 'ignored' && (v.documentId !== null || v.totalChunks !== 0))
      invalid('Invalid ignored result');
    if (v.action !== 'indexed' && !v.reason) invalid('Reason required');
  });
export type IngestionResult = z.infer<typeof ingestionResultSchema>;
export const syncAllResultSchema = z
  .object({
    totalFiles: count,
    indexed: count,
    skipped: count,
    ignored: count,
    failed: count,
    results: z.array(ingestionResultSchema),
  })
  .superRefine((v, ctx) => {
    const counts = { indexed: 0, skipped: 0, ignored: 0, failed: 0 };
    for (const r of v.results) counts[r.action]++;
    if (
      v.totalFiles !== v.results.length ||
      Object.entries(counts).some(([key, value]) => v[key as keyof typeof counts] !== value)
    )
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Batch totals must match results' });
  });
export type SyncAllResult = z.infer<typeof syncAllResultSchema>;
export const indexedDocumentSummarySchema = z.object({
  id: z.string().uuid(),
  r2Key: z.string(),
  title: z.string(),
  environment: z.string(),
  project: z.string().nullable(),
  docType: z.enum(DOC_TYPES),
  docDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  status: z.enum(DOCUMENT_STATUSES),
  errorMessage: z.string().nullable(),
  chunkCount: count,
  updatedAt: z.string().datetime(),
});
export type IndexedDocumentSummary = z.infer<typeof indexedDocumentSummarySchema>;
export const indexedDocumentListSchema = z.array(indexedDocumentSummarySchema);
