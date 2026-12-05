import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  runStorageSmoke,
  parseSmokeArguments,
  storageSmokeMain,
  type SmokeDependencies,
} from '../../src/scripts/storage-smoke';
import { NoteParserService } from '../../src/storage/note-parser.service';
import { ownerA, storageEnv } from '../support/storage-fixtures';

function fixture(failure = '', vaultRoot = '') {
  const relativePath = `${vaultRoot ? `${vaultRoot}/` : ''}profissional/projetos/nexus/_smoke-test.md`;
  let content: string | undefined = failure === 'existing' ? 'preexisting' : undefined;
  let closed = 0,
    deletes = 0,
    heads = 0;
  const events: Record<string, unknown>[] = [];
  const fail = (stage: string) => {
    if (failure === stage) throw new Error('synthetic secret');
  };

  const dependencies: SmokeDependencies = {
    parser: new NoteParserService(vaultRoot),
    report: (event) => events.push(event),
    close: () => {
      closed++;
      fail('close');
    },
    download: async () => {
      fail('download');

      return Buffer.from(content ?? '');
    },
    storage: {
      headObject: async () => {
        heads++;
        fail('head');
        if (failure === 'verification' && heads > 1) throw new Error('verify');

        return content === undefined
          ? null
          : { size: Buffer.byteLength(content), contentType: null, etag: null, lastModified: null };
      },
      putObject: async (input) => {
        fail('put');
        assert.equal(input.createOnly, true);
        if (failure === 'race') {
          content = 'other';
          throw Object.assign(new Error('conflict'), { status: 409 });
        }

        content = failure === 'ambiguous-other' ? 'other' : input.content.toString();
        if (failure.startsWith('ambiguous')) throw new Error('timeout');

        return {
          r2Key: `${input.userId}/${input.relativePath}`,
          etag: null,
          contentHash: new NoteParserService().computeContentHash(content ?? ''),
        };
      },
      listObjects: async () => {
        fail('list');

        return [
          {
            r2Key: `${ownerA}/${relativePath}`,
            relativePath,
            size: 1,
            etag: null,
            lastModified: null,
          },
        ];
      },
      getObjectText: async () => {
        fail('read');

        return {
          r2Key: `${ownerA}/${relativePath}`,
          content: content ?? '',
          contentType: null,
          etag: null,
          lastModified: null,
        };
      },
      getPresignedDownloadUrl: async () => {
        fail('sign');

        return 'https://example.test/temporary-secret';
      },
      deleteObject: async () => {
        deletes++;
        fail('delete');
        content = undefined;
      },
    },
  };
  if (failure === 'serialize')
    dependencies.parser.serializeMarkdownNote = () => {
      throw new Error('serialize');
    };

  if (failure === 'parse')
    dependencies.parser.parseMarkdownNote = () => {
      throw new Error('parse');
    };

  if (failure === 'hash') dependencies.download = async () => Buffer.from('wrong');

  return { dependencies, events, state: () => ({ content, closed, deletes }) };
}

test('smoke verifies full lifecycle, no signed URL leaks, cleanup and resource close', async () => {
  const f = fixture();
  assert.equal(await runStorageSmoke(ownerA, f.dependencies), 0);
  assert.equal(f.state().content, undefined);
  assert.equal(f.state().closed, 1);
  assert(f.events.some((event) => event.validatedFrontmatter));
  assert(!JSON.stringify(f.events).includes('temporary-secret'));
  assert.equal(f.events.at(-1)?.status, 'passed');
});

test('smoke uses the configured vault root for its key and metadata', async () => {
  const f = fixture('', 'Notas - Project Nexus');
  assert.equal(await runStorageSmoke(ownerA, f.dependencies), 0);
  assert.equal(
    f.events[0].r2Key,
    `${ownerA}/Notas - Project Nexus/profissional/projetos/nexus/_smoke-test.md`,
  );
  const parsed = f.events.find((event) => event.inferredMetadata)!;
  assert.equal((parsed.inferredMetadata as Record<string, unknown>).environment, 'profissional');
  assert.equal((parsed.inferredMetadata as Record<string, unknown>).project, 'nexus');
  assert.equal(f.state().content, undefined);
});

test('invalid vault root fails before upload and still closes the smoke dependencies', async () => {
  const f = fixture('', '../Nexus');
  assert.equal(await runStorageSmoke(ownerA, f.dependencies), 1);
  assert.equal(f.state().closed, 1);
  assert.equal(f.state().deletes, 0);
  assert.equal(f.events.at(-1)?.cleanup, 'not-created');
});
for (const phase of [
  'head',
  'serialize',
  'put',
  'list',
  'read',
  'parse',
  'sign',
  'download',
  'hash',
  'delete',
  'verification',
  'close',
  'existing',
  'race',
  'ambiguous',
  'ambiguous-other',
]) {
  test(`smoke failure at ${phase} never reports success or deletes another run`, async () => {
    const f = fixture(phase);
    assert.equal(await runStorageSmoke(ownerA, f.dependencies), 1);
    assert.equal(f.state().closed, 1);
    assert.equal(f.events.at(-1)?.status, 'failed');
    assert(!JSON.stringify(f.events).includes('synthetic secret'));
    if (['existing', 'race', 'ambiguous-other'].includes(phase)) {
      assert.equal(f.state().deletes, 0);
      assert(f.state().content);
    }

    if (['list', 'read', 'parse', 'sign', 'download', 'hash', 'ambiguous'].includes(phase))
      assert.equal(f.state().content, undefined);
  });
}

test('CLI validates arguments/config before constructing dependencies and needs only R2', async (ctx) => {
  const errors: string[] = [];
  ctx.mock.method(console, 'error', (message: unknown) => {
    errors.push(String(message));
  });
  for (const args of [
    [],
    ['--user-id', 'bad'],
    ['--user-id', ownerA, '--user-id', ownerA],
    ['--other', 'x'],
    ['positional'],
  ])
    assert.throws(() => parseSmokeArguments(args));
  assert.equal(parseSmokeArguments(['--user-id', ownerA]), ownerA);
  let created = 0;
  const factory = () => {
    created++;

    return fixture().dependencies;
  };

  assert.equal(await storageSmokeMain(['--user-id', ownerA], {}, factory), 1);
  assert.equal(created, 0);
  assert(errors.at(-1)?.includes('R2_ACCOUNT_ID'));
  assert(!errors.at(-1)?.includes('synthetic-secret'));
  assert.equal(await storageSmokeMain(['--user-id', ownerA], storageEnv, factory), 0);
  assert.equal(created, 1);
});
