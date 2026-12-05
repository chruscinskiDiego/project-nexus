import { z } from 'zod';
import { DOC_TYPES } from '../constants';

export const docTypeSchema = z.enum(DOC_TYPES);
export type DocType = z.infer<typeof docTypeSchema>;
export const isoDateStringSchema = z
  .union([z.string(), z.date()])
  .transform((value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value.trim()))
  .refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
    message: 'date must be in YYYY-MM-DD format',
  });
export const noteFrontmatterSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    environment: z.string().trim().min(1).max(60).optional(),
    project: z.string().trim().min(1).max(100).nullable().optional(),
    type: docTypeSchema.optional(),
    date: isoDateStringSchema.nullable().optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
  })
  .passthrough();
export type NoteFrontmatter = z.output<typeof noteFrontmatterSchema>;
export type NoteFrontmatterInput = z.input<typeof noteFrontmatterSchema>;
export const pathMetadataSchema = z.object({
  userId: z.uuid(),
  r2Key: z.string().min(1),
  relativePath: z.string().min(1),
  filename: z.string().min(1),
  environment: z.string().min(1).nullable(),
  project: z.string().min(1).nullable(),
  docType: docTypeSchema,
  docDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  isAttachment: z.boolean(),
});
export type PathMetadata = z.infer<typeof pathMetadataSchema>;
export interface ParsedNote {
  r2Key: string;
  title: string;
  environment: string;
  project: string | null;
  docType: DocType;
  docDate: string | null;
  tags: string[];
  metadata: Record<string, unknown>;
  body: string;
  rawContent: string;
  contentHash: string;
}
export interface StorageObjectSummary {
  r2Key: string;
  relativePath: string;
  size: number;
  etag: string | null;
  lastModified: string | null;
}
