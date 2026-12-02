import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  unique,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { DOC_TYPES, DOCUMENT_STATUSES, LINK_TYPES } from '@nexus/shared';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  googleId: text('google_id').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable(
  'documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    r2Key: text('r2_key').notNull().unique(),
    title: text('title').notNull(),
    contentHash: text('content_hash').notNull(),
    environment: text('environment').notNull(),
    project: text('project'),
    docType: text('doc_type', { enum: DOC_TYPES }).notNull().default('note'),
    mimeType: text('mime_type').notNull().default('text/markdown'),
    docDate: date('doc_date'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status', { enum: DOCUMENT_STATUSES }).notNull().default('indexed'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_documents_filters').on(
      table.userId,
      table.environment,
      table.project,
      table.docType,
    ),
    index('idx_documents_date').on(table.userId, table.docDate),
    index('idx_documents_metadata').using('gin', table.metadata),
    check('chk_documents_status', sql`${table.status} IN ('pending', 'indexed', 'failed')`),
  ],
);

export const documentChunks = pgTable(
  'document_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    headingPath: text('heading_path'),
    content: text('content').notNull(),
    chunkHash: text('chunk_hash').notNull(),
    tokenCount: integer('token_count'),
    embedding: vector('embedding', { dimensions: 768 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_chunks_doc_index').on(table.documentId, table.chunkIndex),
    index('idx_chunks_embedding_hnsw')
      .using('hnsw', table.embedding.op('vector_cosine_ops'))
      .with({ m: 16, ef_construction: 64 }),
    index('idx_chunks_doc_hash').on(table.documentId, table.chunkHash),
  ],
);

export const documentLinks = pgTable(
  'document_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sourceDocumentId: uuid('source_document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    targetDocumentId: uuid('target_document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    linkType: text('link_type', { enum: LINK_TYPES }).notNull(),
    weight: real('weight').notNull().default(1.0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_links_source_target_type').on(
      table.sourceDocumentId,
      table.targetDocumentId,
      table.linkType,
    ),
    index('idx_links_source').on(table.sourceDocumentId),
    index('idx_links_target').on(table.targetDocumentId),
    check('chk_links_type', sql`${table.linkType} IN ('explicit', 'semantic', 'entity')`),
    check('chk_links_no_self', sql`${table.sourceDocumentId} <> ${table.targetDocumentId}`),
  ],
);

export const mcpTokens = pgTable(
  'mcp_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    tokenPrefix: text('token_prefix').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    allowedEnvironments: text('allowed_environments').array().notNull(),
    permissions: text('permissions')
      .array()
      .notNull()
      .default(sql`ARRAY['read', 'write']::text[]`),
    isActive: boolean('is_active').notNull().default(true),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_mcp_tokens_user').on(table.userId)],
);

export const mcpAuditLogs = pgTable(
  'mcp_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    tokenId: uuid('token_id').references(() => mcpTokens.id, { onDelete: 'set null' }),
    toolName: text('tool_name').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    latencyMs: integer('latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_audit_user_created').on(table.userId, table.createdAt)],
);
