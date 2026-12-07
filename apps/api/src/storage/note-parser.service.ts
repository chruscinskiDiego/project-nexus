import { Injectable } from '@nestjs/common';
import {
  noteFrontmatterSchema,
  isoDateStringSchema,
  type NoteFrontmatterInput,
  type ParsedNote,
} from '@nexus/shared';
import {
  splitUserKey,
  shouldIgnoreKey,
  inferMetadataFromKey,
  normalizeSlug,
  buildVaultRelativePath,
} from './storage-key';
import { readNoteYaml, normalizeNoteMetadata, defineValue, serializeNoteYaml } from './note-yaml';
import { NoteValidationError } from './note-validation.error';
import { computeContentHash } from './content-hash';

function firstH1(body: string): string | undefined {
  let fence: { char: string; length: number } | undefined;
  for (const line of body.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence) fence = { char: marker[1][0], length: marker[1].length };
      else if (marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim())
        fence = undefined;
      continue;
    }

    if (fence) continue;
    const title = /^ {0,3}#[ \t]+(.+)$/
      .exec(line.replace(/^\uFEFF/, ''))?.[1]
      .replace(/[ \t]+#+[ \t]*$/, '')
      .trim();
    if (title) return title;
  }
}

@Injectable()
export class NoteParserService {
  constructor(private readonly vaultRoot = '') {}

  inferMetadataFromKey(r2Key: string) {
    return inferMetadataFromKey(r2Key, this.vaultRoot);
  }

  buildVaultRelativePath(relativePath: string): string {
    return buildVaultRelativePath(relativePath, this.vaultRoot);
  }

  parseMarkdownNote(r2Key: string, rawContent: string): ParsedNote {
    let path;
    try {
      splitUserKey(r2Key, true);
      if (shouldIgnoreKey(r2Key)) throw new NoteValidationError('IGNORED_NOTE');
      path = this.inferMetadataFromKey(r2Key);
    } catch (error) {
      if (error instanceof NoteValidationError) throw error;
      throw new NoteValidationError('INVALID_STORAGE_KEY');
    }

    if (path.isAttachment || !/\.md$/i.test(path.filename))
      throw new NoteValidationError('UNSUPPORTED_NOTE');
    const { data, body } = readNoteYaml(rawContent);
    const result = noteFrontmatterSchema.safeParse(data);
    if (!result.success)
      throw new NoteValidationError(
        'INVALID_FRONTMATTER',
        result.error.issues.map((issue) => ({
          path: issue.path.map((p) => (typeof p === 'number' ? p : String(p))),
          message: 'Invalid frontmatter field',
        })),
      );
    const frontmatter = result.data;
    const environment = frontmatter.environment ?? path.environment;
    if (!environment)
      throw new NoteValidationError('MISSING_NOTE_ENVIRONMENT', [
        { path: ['environment'], message: 'Environment is required' },
      ]);
    const extras: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(data)) {
      if (!['title', 'environment', 'project', 'type', 'date', 'tags'].includes(name))
        defineValue(extras, name, value);
    }

    if (frontmatter.tags !== undefined) defineValue(extras, 'tags', frontmatter.tags);

    return {
      r2Key,
      title: frontmatter.title ?? firstH1(body) ?? path.filename.replace(/\.md$/i, ''),
      environment,
      project: frontmatter.project !== undefined ? frontmatter.project : path.project,
      docType: frontmatter.type ?? path.docType,
      docDate: frontmatter.date !== undefined ? frontmatter.date : path.docDate,
      tags: frontmatter.tags ?? [],
      metadata: normalizeNoteMetadata(extras),
      body,
      rawContent,
      contentHash: computeContentHash(rawContent),
    };
  }

  parseMarkdownNoteForUpdate(
    r2Key: string,
    rawContent: string,
  ): { parsed: ParsedNote; frontmatter: NoteFrontmatterInput } {
    const parsed = this.parseMarkdownNote(r2Key, rawContent);
    const frontmatter = noteFrontmatterSchema.parse(readNoteYaml(rawContent).data);

    return { parsed, frontmatter };
  }

  computeContentHash(rawContent: string | Buffer): string {
    return computeContentHash(rawContent);
  }

  serializeMarkdownNote(frontmatter: NoteFrontmatterInput, body: string): string {
    const result = noteFrontmatterSchema.safeParse(frontmatter);
    if (!result.success)
      throw new NoteValidationError(
        'INVALID_FRONTMATTER',
        result.error.issues.map((issue) => ({
          path: issue.path.map((p) => (typeof p === 'number' ? p : String(p))),
          message: 'Invalid frontmatter field',
        })),
      );
    const clean: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(frontmatter)) {
      defineValue(
        clean,
        name,
        ['title', 'environment', 'project', 'type', 'date', 'tags'].includes(name)
          ? result.data[name]
          : value,
      );
    }

    return serializeNoteYaml(clean, body);
  }

  buildDailyLogRelativePath(environment: string, date: string): string {
    if (typeof environment !== 'string' || /[/\\]/.test(environment))
      throw new NoteValidationError('INVALID_STORAGE_KEY');
    const env = normalizeSlug(environment);
    if (!env || env.startsWith('.')) throw new NoteValidationError('INVALID_STORAGE_KEY');
    const parsedDate = isoDateStringSchema.safeParse(date);
    if (!parsedDate.success)
      throw new NoteValidationError('INVALID_FRONTMATTER', [
        { path: ['date'], message: 'date must be in YYYY-MM-DD format' },
      ]);

    return this.buildVaultRelativePath(
      `${env}/diario/${parsedDate.data.slice(0, 4)}/${parsedDate.data}.md`,
    );
  }
}
