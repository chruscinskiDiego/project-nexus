import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import {
  searchMemoryInputSchema,
  searchMemoryResultSchema,
  logWorkInputSchema,
  type LogWorkInput,
  type LogWorkResult,
  type NoteFrontmatterInput,
  listProjectsInputSchema,
  listProjectsResultSchema,
  type ListProjectsInput,
  type ListProjectsResult,
  type ProjectSummary,
  type McpAuthContext,
  type SearchMemoryInput,
  type SearchMemoryResult,
  type SearchMemoryMatch,
} from '@nexus/shared';
import { DRIZZLE_DB, type DrizzleDb } from '../database/database.provider';
import { EmbeddingService } from '../ai/embedding.service';
import {
  R2StorageService,
  isStrongStorageEtag,
  StorageConditionalConflict,
  StorageWriteOutcomeError,
} from '../storage/r2-storage.service';
import { NoteParserService } from '../storage/note-parser.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { McpDailyLockService } from './mcp-daily-lock.service';
import { dailyClock } from './mcp-clock';
import { authorizeMcp } from './mcp-authorization';
import { invalidInput, McpToolError } from './mcp-tool.error';
@Injectable()
export class McpToolsService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
    private readonly embeddings: EmbeddingService,
    private readonly config: ConfigService,
    private readonly storage: R2StorageService,
    private readonly parser: NoteParserService,
    private readonly ingestion: IngestionService,
    private readonly locks: McpDailyLockService,
  ) {}

  async searchMemory(
    ctx: McpAuthContext,
    rawInput: SearchMemoryInput,
  ): Promise<SearchMemoryResult> {
    const parsed = searchMemoryInputSchema.safeParse(rawInput);
    if (!parsed.success) throw invalidInput();
    const input = parsed.data;
    const allowed = authorizeMcp(ctx, 'read');
    authorizeMcp(ctx, 'read', input.environment);
    const limit = input.limit ?? this.config.getOrThrow<number>('MCP_DEFAULT_SEARCH_LIMIT');
    if (limit > Math.min(20, this.config.getOrThrow<number>('MCP_MAX_SEARCH_LIMIT')))
      throw invalidInput();
    const cutoff =
      input.minSimilarity ?? this.config.getOrThrow<number>('MCP_DEFAULT_SIMILARITY_THRESHOLD');
    try {
      const vector = JSON.stringify(await this.embeddings.embedQuery(input.query));
      const matches = await this.db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL hnsw.iterative_scan = strict_order`);
        const result = await tx.execute<SearchMemoryMatch>(sql`
          SELECT d.id AS "documentId", d.title, d.r2_key AS "r2Key", d.environment,
            d.project, d.doc_type AS "docType", d.doc_date::text AS "docDate",
            c.heading_path AS "headingPath", c.content,
            1 - (c.embedding <=> ${vector}::vector) AS similarity
          FROM document_chunks c JOIN documents d ON d.id = c.document_id
          WHERE d.user_id = ${ctx.userId} AND d.status = 'indexed'
            AND d.environment = ANY(${sql.param(allowed)}::text[])
            AND (${input.environment ?? null}::text IS NULL OR d.environment = ${input.environment ?? null})
            AND (${input.project ?? null}::text IS NULL OR d.project = ${input.project ?? null})
            AND (${input.docType ?? null}::text IS NULL OR d.doc_type = ${input.docType ?? null})
            AND (1 - (c.embedding <=> ${vector}::vector)) >= ${cutoff}
          ORDER BY c.embedding <=> ${vector}::vector ASC LIMIT ${limit}
        `);

        return result.rows.map((row) => ({
          ...row,
          similarity: Number(Number(row.similarity).toFixed(4)),
        }));
      });

      return searchMemoryResultSchema.parse({ count: matches.length, matches });
    } catch {
      throw new McpToolError('SEARCH_UNAVAILABLE', 'search', 'Search unavailable', {
        retryable: true,
      });
    }
  }

  async logWork(ctx: McpAuthContext, rawInput: LogWorkInput): Promise<LogWorkResult> {
    const parsed = logWorkInputSchema.safeParse(rawInput);
    if (!parsed.success) throw invalidInput();
    const input = parsed.data;
    authorizeMcp(ctx, 'write', input.environment);
    let relativePath: string, r2Key: string, clock: ReturnType<typeof dailyClock>;
    try {
      clock = dailyClock(
        new Date(),
        this.config.getOrThrow<string>('MCP_DEFAULT_TIMEZONE'),
        input.date,
      );
      relativePath = this.parser.buildDailyLogRelativePath(input.environment, clock.date);
      r2Key = this.storage.buildKey(ctx.userId, relativePath);
    } catch {
      throw invalidInput();
    }

    const entry = `## ${clock.time}${input.project ? ' — ' + input.project : ''}\n\n${input.summary}`;
    let saved: boolean | null = false;
    const fail = (
      code:
        | 'DAILY_NOTE_INVALID'
        | 'STORAGE_UNAVAILABLE'
        | 'DAILY_LOG_CONFLICT'
        | 'WRITE_OUTCOME_UNKNOWN'
        | 'INDEXING_FAILED',
      stage: 'read' | 'write' | 'ingestion',
      message: string,
      retryable = false,
    ) =>
      new McpToolError(code, stage, message, {
        saved,
        indexed: false,
        r2Key,
        relativePath,
        retryable,
      });
    try {
      return await this.locks.withDailyLock(ctx.userId, r2Key, async (assertHeld) => {
        for (let attempt = 0; attempt < 3; attempt++) {
          assertHeld();
          let snapshot: Awaited<ReturnType<R2StorageService['getObjectText']>> | undefined;
          try {
            snapshot = await this.storage.getObjectText(ctx.userId, relativePath);
          } catch (error) {
            if (!(error instanceof NotFoundException))
              throw fail('STORAGE_UNAVAILABLE', 'read', 'Daily note could not be read', true);
          }

          assertHeld();
          let frontmatter: NoteFrontmatterInput, body: string;
          if (snapshot) {
            try {
              if (!isStrongStorageEtag(snapshot.etag)) throw new Error('Missing strong ETag');
              const note = this.parser.parseMarkdownNoteForUpdate(r2Key, snapshot.content);
              if (note.parsed.environment !== input.environment)
                throw new Error('Environment mismatch');
              frontmatter = {
                ...note.frontmatter,
                tags: [...new Set([...note.parsed.tags, ...(input.tags ?? [])])],
              };
              body = note.parsed.body + '\n\n' + entry;
            } catch {
              throw fail(
                'DAILY_NOTE_INVALID',
                'read',
                'Daily note is invalid or incompatible; correct it in Obsidian',
              );
            }
          } else {
            frontmatter = {
              title: `Diário ${clock.date}`,
              environment: input.environment,
              type: 'daily-log',
              date: clock.date,
              tags: [...new Set(input.tags ?? [])],
            };
            body = `# Diário ${clock.date}\n\n${entry}`;
          }

          let content: string;
          try {
            content = this.parser.serializeMarkdownNote(frontmatter, body);
          } catch {
            throw fail('DAILY_NOTE_INVALID', 'read', 'Daily note cannot be serialized safely');
          }

          assertHeld();
          try {
            await this.storage.putObject({
              userId: ctx.userId,
              relativePath,
              content,
              ...(snapshot ? { ifMatch: snapshot.etag! } : { createOnly: true }),
            });
            saved = true;
          } catch (error) {
            if (error instanceof StorageConditionalConflict && error.retrySafe) {
              if (attempt < 2) continue;
              throw fail(
                'DAILY_LOG_CONFLICT',
                'write',
                'Daily note changed during all write attempts',
                true,
              );
            }

            if (error instanceof StorageWriteOutcomeError && !error.outcomeUnknown)
              throw fail('STORAGE_UNAVAILABLE', 'write', 'Daily note write was rejected', true);
            saved = null;
            throw fail(
              'WRITE_OUTCOME_UNKNOWN',
              'write',
              'Daily note write outcome is unknown; inspect the saved note before retrying',
            );
          }

          assertHeld();
          let indexed;
          try {
            indexed = await this.ingestion.ingestFile(ctx.userId, relativePath);
          } catch {
            throw fail(
              'INDEXING_FAILED',
              'ingestion',
              'Daily note was saved but indexing was not confirmed. Reindex the saved note without repeating log_work.',
            );
          }

          assertHeld();
          if (indexed.action !== 'indexed' && indexed.action !== 'skipped')
            throw fail(
              'INDEXING_FAILED',
              'ingestion',
              'Daily note was saved but indexing was not confirmed. Reindex the saved note without repeating log_work.',
            );

          return {
            r2Key,
            relativePath,
            date: clock.date,
            environment: input.environment,
            project: input.project ?? null,
            createdNewFile: !snapshot,
            indexedChunks: indexed.totalChunks,
          };
        }

        throw fail('DAILY_LOG_CONFLICT', 'write', 'Daily note write conflict', true);
      });
    } catch (error) {
      if (error instanceof McpToolError && error.payload.error.code === 'DAILY_LOCK_LOST')
        throw new McpToolError(
          'DAILY_LOCK_LOST',
          'lock',
          'Daily lock was lost; reconcile the note before retrying',
          { saved, indexed: false, relativePath, r2Key },
        );
      throw error;
    }
  }

  async listProjects(
    ctx: McpAuthContext,
    rawInput: ListProjectsInput,
  ): Promise<ListProjectsResult> {
    const parsed = listProjectsInputSchema.safeParse(rawInput);
    if (!parsed.success) throw invalidInput();
    const input = parsed.data;
    const allowed = authorizeMcp(ctx, 'read');
    authorizeMcp(ctx, 'read', input.environment);
    try {
      const result = await this.db.execute<
        Omit<ProjectSummary, 'lastUpdatedAt' | 'documentCount'> & {
          documentCount: number | string;
          lastUpdatedAt: Date | string;
        }
      >(sql`
        SELECT d.environment, d.project, COUNT(*)::int AS "documentCount", MAX(d.updated_at) AS "lastUpdatedAt"
        FROM documents d
        WHERE d.user_id = ${ctx.userId} AND d.status = 'indexed'
          AND d.environment = ANY(${sql.param(allowed)}::text[])
          AND (${input.environment ?? null}::text IS NULL OR d.environment = ${input.environment ?? null})
          AND d.project IS NOT NULL
        GROUP BY d.environment, d.project
        ORDER BY d.environment ASC, MAX(d.updated_at) DESC
      `);

      return listProjectsResultSchema.parse({
        allowedEnvironments: allowed,
        projects: result.rows.map((row) => ({
          ...row,
          documentCount: Number(row.documentCount),
          lastUpdatedAt: new Date(row.lastUpdatedAt).toISOString(),
        })),
      });
    } catch {
      throw new McpToolError('PROJECTS_UNAVAILABLE', 'projects', 'Projects unavailable', {
        retryable: true,
      });
    }
  }
}
