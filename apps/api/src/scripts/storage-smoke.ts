import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { ConfigService } from '@nestjs/config';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
import {
  noteFrontmatterSchema,
  parseStorageEnvironment,
  type StorageEnvironment,
} from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { createR2Client } from '../storage/storage-client.provider';
import { R2StorageService } from '../storage/r2-storage.service';
import { NoteParserService } from '../storage/note-parser.service';

export interface SmokeDependencies {
  storage: Pick<
    R2StorageService,
    | 'putObject'
    | 'headObject'
    | 'deleteObject'
    | 'getObjectText'
    | 'getPresignedDownloadUrl'
    | 'listObjects'
  >;
  parser: NoteParserService;
  download: (url: string) => Promise<Buffer>;
  close: () => void | Promise<void>;
  report: (event: Record<string, unknown>) => void;
}
export function parseSmokeArguments(args: string[]): string {
  try {
    const parsed = parseArgs({
      args,
      options: { 'user-id': { type: 'string' } },
      strict: true,
      allowPositionals: false,
      tokens: true,
    });
    if (parsed.tokens.filter((t) => t.kind === 'option' && t.name === 'user-id').length !== 1)
      throw new Error('Invalid arguments');

    return z.uuid().parse(parsed.values['user-id']);
  } catch {
    throw new Error('Invalid smoke arguments');
  }
}

function makeSmokeDependencies(env: StorageEnvironment): SmokeDependencies {
  const client = createR2Client(env);

  return {
    storage: new R2StorageService(client, new ConfigService(env), getSignedUrl),
    parser: new NoteParserService(env.R2_VAULT_ROOT),
    download: async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('Signed download failed');

      return Buffer.from(await response.arrayBuffer());
    },
    close: () => client.destroy(),
    report: (event) => console.log(JSON.stringify(event)),
  };
}

export async function runStorageSmoke(userId: string, deps: SmokeDependencies): Promise<number> {
  let relativePath = '',
    r2Key = '';
  const runId = randomUUID();
  let raw: string | undefined;
  let owned = false,
    attempted = false;
  let cleanup = 'not-created',
    stage = 'arguments',
    code = 1;
  const report = (event: Record<string, unknown>) => deps.report({ stage, ...event });
  const remove = async () => {
    await deps.storage.deleteObject(userId, relativePath);
    report({ operation: 'delete', status: 'passed' });
    assert.equal(await deps.storage.headObject(userId, relativePath), null);
    report({ operation: 'head', status: 'passed', exists: false });
    owned = false;
    cleanup = 'removed-and-verified';
  };

  try {
    z.uuid().parse(userId);
    relativePath = deps.parser.buildVaultRelativePath('profissional/projetos/nexus/_smoke-test.md');
    r2Key = `${userId}/${relativePath}`;
    stage = 'head';
    report({ userId, r2Key });
    assert.equal(await deps.storage.headObject(userId, relativePath), null);
    report({ status: 'passed', exists: false });
    stage = 'serialize';
    const frontmatter = noteFrontmatterSchema.parse({
      title: 'Storage smoke',
      tags: ['smoke'],
      status: 'temporary',
      smokeRunId: runId,
    });
    raw = deps.parser.serializeMarkdownNote(frontmatter, '# Storage smoke\nConteúdo de teste.');
    const hash = deps.parser.computeContentHash(raw);
    stage = 'upload';
    attempted = true;
    let uploaded;
    try {
      uploaded = await deps.storage.putObject({
        userId,
        relativePath,
        content: raw,
        createOnly: true,
      });
      owned = true;
    } catch (error) {
      if (error && typeof error === 'object' && 'status' in error && error.status === 409)
        attempted = false;
      throw error;
    }

    assert.equal(uploaded.r2Key, r2Key);
    assert.equal(uploaded.contentHash, hash);
    report({ status: 'passed' });
    stage = 'list';
    assert(
      (
        await deps.storage.listObjects(
          userId,
          deps.parser.buildVaultRelativePath('profissional/projetos/nexus/'),
        )
      ).some((item) => item.r2Key === r2Key),
    );
    report({ status: 'passed' });
    stage = 'read';
    const downloaded = await deps.storage.getObjectText(userId, relativePath);
    assert.equal(downloaded.r2Key, r2Key);
    assert.equal(downloaded.content, raw);
    report({ status: 'passed' });
    stage = 'parse';
    const note = deps.parser.parseMarkdownNote(r2Key, downloaded.content);
    assert.deepEqual(
      [note.environment, note.project, note.docType, note.docDate],
      ['profissional', 'nexus', 'note', null],
    );
    assert.equal(note.title, frontmatter.title);
    assert.deepEqual(note.tags, frontmatter.tags);
    assert.equal(note.metadata.smokeRunId, runId);
    assert.equal(note.contentHash, hash);
    report({
      status: 'passed',
      inferredMetadata: deps.parser.inferMetadataFromKey(r2Key),
      validatedFrontmatter: frontmatter,
      contentHash: hash,
    });
    stage = 'sign';
    const url = await deps.storage.getPresignedDownloadUrl(userId, relativePath);
    report({ status: 'passed' });
    stage = 'download';
    assert.equal(deps.parser.computeContentHash(await deps.download(url)), hash);
    report({ status: 'passed' });
    stage = 'delete';
    await remove();
    report({ status: 'passed', cleanup });
    code = 0;
  } catch {
    report({ status: 'failed', code: 'SMOKE_STAGE_FAILED' });
  } finally {
    if (attempted && !owned && cleanup !== 'removed-and-verified') {
      stage = 'recover-upload';
      cleanup = 'inconclusive';
      try {
        const recovered = await deps.storage.getObjectText(userId, relativePath);
        // The serialized body contains this run's UUID; never delete another writer's content.
        if (raw !== undefined && recovered.content === raw && recovered.r2Key === r2Key)
          owned = true;
      } catch {
        /* An absent object cannot prove that an upload is no longer in flight. */
      }
    }

    if (owned) {
      stage = 'cleanup';
      try {
        await remove();
      } catch {
        cleanup = 'failed';
        code = 1;
        report({ status: 'failed', code: 'SMOKE_CLEANUP_FAILED' });
      }
    }

    stage = 'close';
    try {
      await deps.close();
    } catch {
      code = 1;
      report({ status: 'failed', code: 'SMOKE_CLOSE_FAILED' });
    }
  }

  deps.report({ stage: 'complete', status: code === 0 ? 'passed' : 'failed', cleanup });

  return code;
}

export async function storageSmokeMain(
  argv = process.argv.slice(2),
  environment?: Record<string, unknown>,
  factory = makeSmokeDependencies,
): Promise<number> {
  try {
    const userId = parseSmokeArguments(argv);
    if (!environment) loadRootEnv();
    const env = parseStorageEnvironment(environment ?? process.env);

    return await runStorageSmoke(userId, factory(env));
  } catch (error) {
    const message =
      error instanceof Error &&
      /^Invalid environment configuration: R2_[A-Z_]+(?:, R2_[A-Z_]+)*$/.test(error.message)
        ? error.message
        : 'Storage smoke initialization failed: verify --user-id and R2 environment configuration';
    console.error(message);

    return 1;
  }
}

if (require.main === module) {
  void storageSmokeMain().then((code) => {
    process.exitCode = code;
  });
}
