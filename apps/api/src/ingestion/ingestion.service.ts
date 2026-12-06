import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, count, desc, eq } from 'drizzle-orm';
import type { Genkit } from 'genkit';
import {
  ingestDocumentInputSchema,
  ingestionResultSchema,
  indexedDocumentListSchema,
  syncAllRequestSchema,
  syncAllResultSchema,
  type IngestDocumentInput,
  type IngestionResult,
  type ParsedNote,
  type SyncAllResult,
} from '@nexus/shared';
import { DRIZZLE_DB, type DrizzleDb } from '../database/database.provider';
import { documents, documentChunks } from '../database/schema';
import { R2StorageService } from '../storage/r2-storage.service';
import { NoteParserService } from '../storage/note-parser.service';
import { NoteValidationError } from '../storage/note-validation.error';
import { shouldIgnoreKey, splitUserKey, normalizeRelativePath } from '../storage/storage-key';
import { EmbeddingService, assertUnitEmbedding } from '../ai/embedding.service';
import { GENKIT_AI } from '../ai/genkit.provider';
import { MarkdownChunkerService, type DocumentChunkDraft } from './markdown-chunker.service';
import { createIngestDocumentFlow } from './ingest-document.flow';
export type StoredDocument = typeof documents.$inferSelect;
export type ResolvedChunk = DocumentChunkDraft & { embedding: number[] };
export class IngestionUnavailableException extends ServiceUnavailableException {
  constructor(readonly partialResults: IngestionResult[] = []) {
    super({ statusCode: 503, code: 'INGESTION_UNAVAILABLE', message: 'Ingestion unavailable' });
  }
}
const duration = (start: number) => Math.max(0, Math.floor(performance.now() - start));
@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);
  private readonly flow: ReturnType<typeof createIngestDocumentFlow>;
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
    private readonly storage: R2StorageService,
    private readonly parser: NoteParserService,
    private readonly chunker: MarkdownChunkerService,
    private readonly embeddings: EmbeddingService,
    @Inject(GENKIT_AI) ai: Genkit,
    private readonly config: ConfigService,
  ) {
    this.flow = createIngestDocumentFlow(ai, (input) => this.ingestFileCore(input));
  }

  async ingestFile(userId: string, relativePath: string, force = false): Promise<IngestionResult> {
    const input = ingestDocumentInputSchema.safeParse({ userId, relativePath, force });
    if (!input.success)
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_INGESTION_INPUT',
        message: 'Invalid ingestion input',
      });
    const key = this.storage.buildKey(input.data.userId, input.data.relativePath);

    return this.flow({ ...input.data, relativePath: splitUserKey(key).relativePath });
  }

  async syncAllForUser(userId: string, prefix?: string, force = false): Promise<SyncAllResult> {
    this.storage.buildKey(userId, '_ingestion-validation.md');
    const request = syncAllRequestSchema.safeParse({ prefix, force });
    if (!request.success)
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_INGESTION_INPUT',
        message: 'Invalid ingestion input',
      });
    let normalized: string | undefined;
    try {
      normalized =
        request.data.prefix === undefined
          ? undefined
          : normalizeRelativePath(request.data.prefix, true);
    } catch {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_STORAGE_KEY',
        message: 'Invalid storage prefix',
      });
    }

    const results: IngestionResult[] = [];
    try {
      const objects = await this.storage.listObjects(userId, normalized);
      for (const object of objects) {
        if (this.storage.buildKey(userId, object.relativePath) !== object.r2Key)
          throw new Error('Invalid storage scope');
        results.push(await this.ingestFile(userId, object.relativePath, request.data.force));
      }
    } catch {
      throw new IngestionUnavailableException(results.slice());
    }

    const summary = {
      totalFiles: results.length,
      indexed: 0,
      skipped: 0,
      ignored: 0,
      failed: 0,
      results,
    };
    for (const result of results) summary[result.action]++;

    return syncAllResultSchema.parse(summary);
  }

  async listDocumentsForUser(userId: string) {
    this.storage.buildKey(userId, '_ingestion-validation.md');
    const rows = await this.db
      .select({
        id: documents.id,
        r2Key: documents.r2Key,
        title: documents.title,
        environment: documents.environment,
        project: documents.project,
        docType: documents.docType,
        docDate: documents.docDate,
        status: documents.status,
        errorMessage: documents.errorMessage,
        chunkCount: count(documentChunks.id),
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .leftJoin(documentChunks, eq(documentChunks.documentId, documents.id))
      .where(eq(documents.userId, userId))
      .groupBy(documents.id)
      .orderBy(desc(documents.updatedAt));

    return indexedDocumentListSchema.parse(
      rows.map((row) => ({
        ...row,
        chunkCount: Number(row.chunkCount),
        updatedAt: row.updatedAt.toISOString(),
      })),
    );
  }

  async deleteDocumentByKey(userId: string, relativePath: string): Promise<{ deleted: boolean }> {
    const key = this.storage.buildKey(userId, relativePath);
    const deleted = await this.db
      .delete(documents)
      .where(and(eq(documents.userId, userId), eq(documents.r2Key, key)))
      .returning({ id: documents.id });

    return { deleted: deleted.length > 0 };
  }

  private async ingestFileCore(input: IngestDocumentInput): Promise<IngestionResult> {
    const start = performance.now();
    const r2Key = this.storage.buildKey(input.userId, input.relativePath);
    let ignored: string | undefined;
    const root = this.config.get<string>('R2_VAULT_ROOT') ?? '';
    if (shouldIgnoreKey(r2Key)) ignored = 'ignored-storage-key';
    else if (root && !input.relativePath.startsWith(root + '/')) ignored = 'outside-vault-root';
    else if (
      !/\.md$/i.test(input.relativePath) ||
      this.parser.inferMetadataFromKey(r2Key).isAttachment
    )
      ignored = 'non-markdown-file';
    if (ignored) {
      this.logger.log('Ignored ingestion file: ' + ignored);

      return {
        r2Key,
        documentId: null,
        action: 'ignored',
        reason: ignored,
        totalChunks: 0,
        reusedChunks: 0,
        embeddedChunks: 0,
        durationMs: duration(start),
      };
    }

    let parsed: ParsedNote | undefined;
    let rawContent: string | undefined;
    let stage = 'Document lookup failed';
    try {
      const existing = await this.findDocument(input.userId, r2Key);
      stage = 'Storage read failed';
      const { content } = await this.storage.getObjectText(input.userId, input.relativePath);
      rawContent = content;
      stage = 'Note parsing failed';
      parsed = this.parser.parseMarkdownNote(r2Key, content);
      if (
        existing?.status === 'indexed' &&
        existing.contentHash === parsed.contentHash &&
        !input.force
      )
        return {
          r2Key,
          documentId: existing.id,
          action: 'skipped',
          reason: 'content_hash_unchanged',
          totalChunks: await this.getChunkCount(existing.id),
          reusedChunks: 0,
          embeddedChunks: 0,
          durationMs: duration(start),
        };
      if (input.force) this.logger.log('Manual forced reindex requested');
      stage = 'Markdown chunking failed';
      const drafts = this.chunker.chunkMarkdown(parsed.title, parsed.body);
      stage = 'Chunk diff failed';
      const previous = existing && !input.force ? await this.loadChunks(existing.id) : [];
      const byHash = new Map(previous.map((chunk) => [chunk.chunkHash, chunk.embedding]));
      const pending = drafts.filter((draft) => !byHash.has(draft.chunkHash));
      for (const draft of drafts) {
        const vector = byHash.get(draft.chunkHash);
        if (vector) assertUnitEmbedding(vector);
      }

      stage = 'Embedding generation failed';
      const vectors = await this.embeddings.embedDocuments(pending.map((d) => d.embeddingInput));
      if (vectors.length !== pending.length)
        throw new Error('Invalid embedding response cardinality');
      let index = 0;
      const chunks = drafts.map((draft) => ({
        ...draft,
        embedding: byHash.get(draft.chunkHash) ?? vectors[index++],
      }));
      stage = 'Index publication failed';

      return await this.publish(
        input.userId,
        parsed,
        chunks,
        { reused: drafts.length - pending.length, embedded: pending.length },
        start,
      );
    } catch (error) {
      const reason =
        error instanceof NoteValidationError
          ? error.code
          : error instanceof Error && error.message.startsWith('Invalid embedding')
            ? 'Invalid embedding response'
            : stage;
      try {
        const prior = await this.recordFailure(input.userId, r2Key, reason, parsed, rawContent);

        return {
          r2Key,
          ...prior,
          action: 'failed',
          reason,
          reusedChunks: 0,
          embeddedChunks: 0,
          durationMs: duration(start),
        };
      } catch {
        throw new IngestionUnavailableException();
      }
    }
  }

  protected async findDocument(userId: string, r2Key: string): Promise<StoredDocument | undefined> {
    return (
      await this.db
        .select()
        .from(documents)
        .where(and(eq(documents.userId, userId), eq(documents.r2Key, r2Key)))
        .limit(1)
    )[0];
  }

  protected async getChunkCount(documentId: string): Promise<number> {
    return Number(
      (
        await this.db
          .select({ n: count(documentChunks.id) })
          .from(documentChunks)
          .where(eq(documentChunks.documentId, documentId))
      )[0].n,
    );
  }

  protected async loadChunks(
    documentId: string,
  ): Promise<{ chunkHash: string; embedding: number[] }[]> {
    return this.db
      .select({ chunkHash: documentChunks.chunkHash, embedding: documentChunks.embedding })
      .from(documentChunks)
      .where(eq(documentChunks.documentId, documentId));
  }

  protected async publish(
    userId: string,
    parsed: ParsedNote,
    chunks: ResolvedChunk[],
    counts: { reused: number; embedded: number },
    start: number,
  ): Promise<IngestionResult> {
    for (const chunk of chunks) assertUnitEmbedding(chunk.embedding);
    const candidate = await this.db.transaction(async (tx) => {
      const values = {
        userId,
        r2Key: parsed.r2Key,
        title: parsed.title,
        contentHash: parsed.contentHash,
        environment: parsed.environment,
        project: parsed.project,
        docType: parsed.docType,
        mimeType: 'text/markdown',
        docDate: parsed.docDate,
        metadata: parsed.metadata,
        status: 'indexed' as const,
        errorMessage: null,
        updatedAt: new Date(),
      };
      const [{ id } = {}] = await tx
        .insert(documents)
        .values(values)
        .onConflictDoUpdate({
          target: documents.r2Key,
          set: { ...values },
          setWhere: eq(documents.userId, userId),
        })
        .returning({ id: documents.id });
      if (!id) throw new Error('Document owner conflict');
      await tx.delete(documentChunks).where(eq(documentChunks.documentId, id));
      for (let offset = 0; offset < chunks.length; offset += 100)
        await tx.insert(documentChunks).values(
          chunks.slice(offset, offset + 100).map((c) => ({
            documentId: id,
            chunkIndex: c.chunkIndex,
            headingPath: c.headingPath,
            content: c.content,
            chunkHash: c.chunkHash,
            tokenCount: c.tokenCount,
            embedding: c.embedding,
          })),
        );

      return ingestionResultSchema.parse({
        r2Key: parsed.r2Key,
        documentId: id,
        action: 'indexed',
        totalChunks: chunks.length,
        reusedChunks: counts.reused,
        embeddedChunks: counts.embedded,
        durationMs: duration(start),
      });
    });

    return { ...candidate, durationMs: duration(start) };
  }

  protected async recordFailure(
    userId: string,
    r2Key: string,
    reason: string,
    parsed?: ParsedNote,
    rawContent?: string,
  ): Promise<{ documentId: string; totalChunks: number }> {
    const inferred = this.parser.inferMetadataFromKey(r2Key);
    const supplied = parsed?.docDate;
    let docDate: string | null = null;
    if (supplied) {
      const timestamp = Date.parse(supplied + 'T00:00:00.000Z');
      if (
        Number(supplied.slice(0, 4)) >= 1 &&
        Number.isFinite(timestamp) &&
        new Date(timestamp).toISOString().slice(0, 10) === supplied
      )
        docDate = supplied;
    }

    const values = {
      userId,
      r2Key,
      title: parsed?.title ?? inferred.filename.replace(/\.md$/i, ''),
      contentHash: parsed?.contentHash ?? this.parser.computeContentHash(rawContent ?? ''),
      environment: parsed?.environment ?? inferred.environment ?? 'shared',
      project: parsed?.project ?? null,
      docType: parsed?.docType ?? ('note' as const),
      mimeType: 'text/markdown',
      docDate,
      metadata: parsed?.metadata ?? {},
      status: 'failed' as const,
      errorMessage: reason,
      updatedAt: new Date(),
    };
    const [record] = await this.db
      .insert(documents)
      .values(values)
      .onConflictDoUpdate({
        target: documents.r2Key,
        set: { status: 'failed', errorMessage: reason, updatedAt: new Date() },
        setWhere: eq(documents.userId, userId),
      })
      .returning({ id: documents.id });
    if (!record) throw new Error('Diagnosis unavailable');

    return { documentId: record.id, totalChunks: await this.getChunkCount(record.id) };
  }
}
