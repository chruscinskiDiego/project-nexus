import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import type { Genkit } from 'genkit';
import type { ParsedNote, IngestionResult, StorageObjectSummary } from '@nexus/shared';
import { IngestionService, type StoredDocument, type ResolvedChunk } from './ingestion.service';
import { MarkdownChunkerService } from './markdown-chunker.service';
import { NoteParserService } from '../storage/note-parser.service';
import { validateUserId, normalizeRelativePath } from '../storage/storage-key';
import type { R2StorageService } from '../storage/r2-storage.service';
import { EmbeddingService } from '../ai/embedding.service';
import type { ConfiguredEmbedder } from '../ai/genkit.provider';
import type { DrizzleDb } from '../database/database.provider';
import { FakeGenkit, ingestionNote } from '../../test/support/ingestion-fixtures';
import { ownerA, ownerB } from '../../test/support/storage-fixtures';
class MemoryIngestion extends IngestionService {
  current?: StoredDocument;
  rows: ResolvedChunk[] = [];
  failPublish = false;
  failDiagnostic = false;
  readonly source: {
    raw: string;
    reads: number;
    failRead: boolean;
    listed: StorageObjectSummary[];
    listError: boolean;
  };

  readonly fake: FakeGenkit;
  constructor(root = '') {
    const ai = new FakeGenkit();
    const config = new ConfigService({
      INGESTION_MAX_CHUNK_TOKENS: 128,
      INGESTION_EMBEDDING_BATCH_SIZE: 50,
      R2_VAULT_ROOT: root,
    });
    const source: MemoryIngestion['source'] = {
      raw: ingestionNote,
      reads: 0,
      failRead: false,
      listed: [],
      listError: false,
    };
    const storage = {
      buildKey: (userId: string, path: string) => {
        validateUserId(userId);

        return userId + '/' + normalizeRelativePath(path);
      },
      listObjects: async () => {
        if (source.listError) throw new Error('secret listing failure');

        return source.listed;
      },
      getObjectText: async () => {
        source.reads++;
        if (source.failRead) throw new Error('secret read failure');

        return { content: source.raw };
      },
    };
    super(
      {} as DrizzleDb,
      storage as unknown as R2StorageService,
      new NoteParserService(root),
      new MarkdownChunkerService(128),
      new EmbeddingService(ai as unknown as Genkit, {} as ConfiguredEmbedder, config),
      ai as unknown as Genkit,
      config,
    );
    this.source = source;
    this.fake = ai;
  }

  protected async findDocument(userId: string, key: string) {
    return this.current?.userId === userId && this.current.r2Key === key ? this.current : undefined;
  }

  protected async getChunkCount() {
    return this.rows.length;
  }

  protected async loadChunks() {
    return this.rows;
  }

  protected async publish(
    userId: string,
    parsed: ParsedNote,
    chunks: ResolvedChunk[],
    counts: { reused: number; embedded: number },
    start: number,
  ): Promise<IngestionResult> {
    if (this.failPublish) throw new Error('secret persistence failure');
    this.current = {
      ...parsed,
      id: ownerB,
      userId,
      mimeType: 'text/markdown',
      status: 'indexed',
      errorMessage: null,
      createdAt: this.current?.createdAt ?? new Date(),
      updatedAt: new Date(),
    };
    this.rows = chunks;

    return {
      r2Key: parsed.r2Key,
      documentId: ownerB,
      action: 'indexed',
      totalChunks: chunks.length,
      reusedChunks: counts.reused,
      embeddedChunks: counts.embedded,
      durationMs: Math.max(0, Math.floor(performance.now() - start)),
    };
  }

  protected async recordFailure(userId: string, key: string, reason: string, parsed?: ParsedNote) {
    if (this.failDiagnostic) throw new Error('database down');
    const previous = await this.findDocument(userId, key);
    this.current = previous
      ? { ...previous, status: 'failed', errorMessage: reason, updatedAt: new Date() }
      : {
          id: ownerB,
          userId,
          r2Key: key,
          title: parsed?.title ?? 'note',
          contentHash: parsed?.contentHash ?? '',
          environment: 'profissional',
          project: null,
          docType: 'note',
          mimeType: 'text/markdown',
          docDate: null,
          metadata: {},
          status: 'failed',
          errorMessage: reason,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

    return { documentId: ownerB, totalChunks: this.rows.length };
  }
}
test('first file including uppercase Markdown indexes context; empty body removes all chunks', async () => {
  const service = new MemoryIngestion();
  const result = await service.ingestFile(ownerA, 'profissional/a.MD');
  assert.equal(result.action, 'indexed');
  assert.equal(result.totalChunks, 3);
  assert.equal(result.embeddedChunks, 3);
  assert.equal(service.fake.flows, 1);
  assert(service.rows[0].embeddingInput.startsWith('Título: Ingestion acceptance\nSeção: # A'));
  service.source.raw = '---\nenvironment: profissional\n---\n';
  const empty = await service.ingestFile(ownerA, 'profissional/a.MD');
  assert.equal(empty.totalChunks, 0);
  assert.equal(service.rows.length, 0);
});
test('ignored paths never read or generate; invalid keys never create a diagnosis', async () => {
  for (const path of [
    '_anexos/a.md',
    'profissional/a.png',
    'profissional/.hidden.md',
    'profissional/a.tmp',
    'profissional/x.conflict.md',
  ]) {
    const service = new MemoryIngestion();
    assert.equal((await service.ingestFile(ownerA, path)).action, 'ignored');
    assert.equal(service.source.reads, 0);
    assert.equal(service.fake.calls.length, 0);
    assert.equal(service.current, undefined);
  }

  const scoped = new MemoryIngestion('Notas - Project Nexus');
  assert.equal((await scoped.ingestFile(ownerA, 'profissional/a.md')).reason, 'outside-vault-root');
  assert.equal(scoped.source.reads, 0);
  const invalid = new MemoryIngestion();
  await assert.rejects(() => invalid.ingestFile(ownerA, '../a.md'));
  await assert.rejects(() => invalid.ingestFile('invalid', 'a.md'));
  assert.equal(invalid.current, undefined);
});
test('unchanged content skips with zero API; one changed section embeds only one and preserves two', async () => {
  const service = new MemoryIngestion();
  const path = 'profissional/a.md';
  await service.ingestFile(ownerA, path);
  const previousDate = service.current?.updatedAt;
  service.fake.calls = [];
  const skip = await service.ingestFile(ownerA, path);
  assert.equal(skip.action, 'skipped');
  assert.equal(skip.reason, 'content_hash_unchanged');
  assert.equal(skip.totalChunks, 3);
  assert.equal(skip.reusedChunks, 0);
  assert.equal(service.fake.calls.length, 0);
  assert.equal(service.current?.updatedAt, previousDate);
  service.source.raw = service.source.raw.replace('Beta paragraph.', 'Changed beta.');
  const changed = await service.ingestFile(ownerA, path);
  assert.equal(changed.reusedChunks, 2);
  assert.equal(changed.embeddedChunks, 1);
  assert.equal((service.fake.calls[0].content as string[]).length, 1);
  service.fake.calls = [];
  service.source.raw = service.source.raw.replace('project: nexus', 'project: other');
  const metadata = await service.ingestFile(ownerA, path);
  assert.equal(metadata.reusedChunks, 3);
  assert.equal(metadata.embeddedChunks, 0);
  assert.equal(service.fake.calls.length, 0);
  const force = await service.ingestFile(ownerA, path, true);
  assert.equal(force.embeddedChunks, 3);
  assert.equal(force.reusedChunks, 0);
  assert.equal((service.fake.inputs.at(-1) as { force: boolean }).force, true);
});
test('context changes invalidate only affected hashes, reordered and repeated sections retain positions', async () => {
  const service = new MemoryIngestion();
  const path = 'profissional/a.md';
  await service.ingestFile(ownerA, path);
  service.source.raw = service.source.raw.replace('# B', '## B');
  const ancestor = await service.ingestFile(ownerA, path);
  assert.equal(ancestor.reusedChunks, 2);
  assert.equal(ancestor.embeddedChunks, 1);
  service.source.raw = service.source.raw.replace(
    'title: Ingestion acceptance',
    'title: New title',
  );
  const title = await service.ingestFile(ownerA, path);
  assert.equal(title.embeddedChunks, 3);
  service.source.raw = '---\ntitle: Stable\nenvironment: profissional\n---\n# A\nSame\n# A\nSame';
  await service.ingestFile(ownerA, path);
  const repeat = await service.ingestFile(ownerA, path, true);
  assert.equal(repeat.totalChunks, 2);
  assert.deepEqual(
    service.rows.map((c) => c.chunkIndex),
    [0, 1],
  );
  service.source.raw = service.source.raw + '\n';
  const duplicate = await service.ingestFile(ownerA, path);
  assert.equal(duplicate.reusedChunks, 2);
  assert.equal(duplicate.embeddedChunks, 0);
  if (service.current) service.current.status = 'failed';
  const retry = await service.ingestFile(ownerA, path);
  assert.equal(retry.action, 'indexed');
});
test('failed generation/publication preserves old content and vectors; recovery clears error', async () => {
  const service = new MemoryIngestion();
  const path = 'profissional/a.md';
  await service.ingestFile(ownerA, path);
  const hash = service.current?.contentHash;
  const rows = service.rows;
  service.source.raw = service.source.raw.replace('Beta', 'Edited beta');
  service.fake.fail = true;
  const failure = await service.ingestFile(ownerA, path);
  assert.equal(failure.action, 'failed');
  assert.equal(failure.reusedChunks, 0);
  assert.equal(failure.embeddedChunks, 0);
  assert.equal(failure.totalChunks, 3);
  assert.equal(service.current?.contentHash, hash);
  assert.equal(service.rows, rows);
  assert(!failure.reason?.includes('secret'));
  service.fake.fail = false;
  const retry = await service.ingestFile(ownerA, path);
  assert.equal(retry.action, 'indexed');
  assert.equal(service.current?.errorMessage, null);
  service.failPublish = true;
  service.source.raw += 'changed';
  assert.equal((await service.ingestFile(ownerA, path)).action, 'failed');
  service.failPublish = false;
  service.source.failRead = true;
  assert.equal((await service.ingestFile(ownerA, path)).action, 'failed');
  service.source.failRead = false;
  service.failDiagnostic = true;
  service.fake.fail = true;
  service.source.raw += 'again';
  await assert.rejects(() => service.ingestFile(ownerA, path), { status: 503 });
});
test('sync-all uses shared flow sequentially, counts ignored/failed, rejects list errors and retains partial results', async () => {
  const service = new MemoryIngestion();
  service.source.listed = ['profissional/a.md', '_anexos/a.md', 'profissional/image.png'].map(
    (relativePath) => ({
      r2Key: ownerA + '/' + relativePath,
      relativePath,
      size: 1,
      etag: null,
      lastModified: null,
    }),
  );
  const batch = await service.syncAllForUser(ownerA);
  assert.equal(batch.totalFiles, 3);
  assert.equal(batch.indexed, 1);
  assert.equal(batch.ignored, 2);
  assert.equal(service.source.reads, 1);
  assert.equal(service.fake.inputs.length, 3);
  const empty = new MemoryIngestion();
  assert.equal((await empty.syncAllForUser(ownerA)).totalFiles, 0);
  empty.source.listError = true;
  await assert.rejects(() => empty.syncAllForUser(ownerA), { status: 503 });
  const partial = new MemoryIngestion();
  partial.source.listed = service.source.listed.slice(0, 2).reverse();
  partial.source.failRead = true;
  partial.failDiagnostic = true;
  await assert.rejects(
    () => partial.syncAllForUser(ownerA),
    (error: Error & { partialResults?: unknown[] }) => error.partialResults?.length === 1,
  );
  await assert.rejects(() => service.syncAllForUser(ownerA, '../'), { status: 400 });
});

test('reordering and removing sections preserve embeddings by content hash rather than position', async () => {
  const service = new MemoryIngestion();
  const path = 'profissional/a.md';
  await service.ingestFile(ownerA, path);
  const header = ingestionNote.slice(0, ingestionNote.indexOf('# A'));
  service.source.raw =
    header + '# C\nGamma paragraph.\n\n# A\nAlpha paragraph.\n\n# B\nBeta paragraph.\n';
  const reordered = await service.ingestFile(ownerA, path);
  assert.equal(reordered.reusedChunks, 3);
  assert.equal(reordered.embeddedChunks, 0);
  assert.deepEqual(
    service.rows.map((c) => c.headingPath),
    ['# C', '# A', '# B'],
  );
  assert.equal(service.rows[0].embedding[2], 1);
  service.source.raw = header + '# C\nGamma paragraph.\n\n# B\nBeta paragraph.\n';
  const removed = await service.ingestFile(ownerA, path);
  assert.equal(removed.totalChunks, 2);
  assert.equal(removed.reusedChunks, 2);
  assert.equal(removed.embeddedChunks, 0);
});
test('invalid cached vectors fail explicitly before a new publication', async () => {
  const service = new MemoryIngestion();
  const path = 'profissional/a.md';
  await service.ingestFile(ownerA, path);
  service.rows[0].embedding = Array(768).fill(0);
  service.source.raw = service.source.raw.replace('project: nexus', 'project: changed');
  const failed = await service.ingestFile(ownerA, path);
  assert.equal(failed.action, 'failed');
  assert.equal(failed.reason, 'Invalid embedding response');
  assert.equal(failed.totalChunks, 3);
});
test('batch generation stays sequential and continues after a diagnosed individual failure', async () => {
  const service = new MemoryIngestion();
  service.source.listed = ['profissional/a.md', 'profissional/b.md'].map((relativePath) => ({
    r2Key: ownerA + '/' + relativePath,
    relativePath,
    size: 1,
    etag: null,
    lastModified: null,
  }));
  let active = 0;
  let maximum = 0;
  let calls = 0;
  service.fake.embedMany = async (input) => {
    active++;
    maximum = Math.max(maximum, active);
    await new Promise<void>((resolve) => setImmediate(resolve));
    active--;
    if (++calls === 1) throw new Error('secret failure');

    return input.content.map(() => ({
      embedding: Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)),
    }));
  };

  const summary = await service.syncAllForUser(ownerA);
  assert.equal(summary.failed, 1);
  assert.equal(summary.indexed, 1);
  assert.equal(summary.totalFiles, 2);
  assert.equal(maximum, 1);
});
