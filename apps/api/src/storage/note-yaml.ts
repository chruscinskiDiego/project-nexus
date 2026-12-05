import matter from 'gray-matter';
import { load, dump, DEFAULT_SCHEMA } from 'js-yaml';
import { NoteValidationError, type NoteIssue } from './note-validation.error';

function invalidFrontmatter(): never {
  throw new NoteValidationError('INVALID_FRONTMATTER', [
    { path: [], message: 'Invalid or unsupported YAML frontmatter' },
  ]);
}

function parseYaml(source: string): Record<string, unknown> {
  const value: unknown = load(source, { schema: DEFAULT_SCHEMA });
  if (value === undefined) return {};
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
  )
    return invalidFrontmatter();

  return value as Record<string, unknown>;
}

const safeOptions = {
  language: 'yaml',
  engines: {
    yaml: { parse: parseYaml },
    yml: { parse: parseYaml },
    javascript: { parse: invalidFrontmatter },
    json: { parse: invalidFrontmatter },
  },
};
export function readNoteYaml(raw: string): { data: Record<string, unknown>; body: string } {
  const logical = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
  const first = logical.split(/\r?\n/, 1)[0];
  if (!first.startsWith('---') || first.startsWith('----')) return { data: {}, body: raw };
  if (!/^---(?:[ \t]*(?:yaml|yml))?[ \t]*$/.test(first)) return invalidFrontmatter();
  const start = logical.indexOf('\n');
  if (start < 0) return invalidFrontmatter();
  const closing = /^---[ \t]*\r?$/gm;
  closing.lastIndex = start + 1;
  const match = closing.exec(logical);
  if (!match) return invalidFrontmatter();
  const yaml = logical.slice(start + 1, match.index);
  const after = logical.indexOf('\n', match.index);
  try {
    // Canonical opening prevents gray-matter language detection from selecting another engine.
    const parsed = matter(`---\n${yaml}---\n`, safeOptions);

    return {
      data: parsed.data as Record<string, unknown>,
      body: after < 0 ? '' : logical.slice(after + 1),
    };
  } catch {
    return invalidFrontmatter();
  }
}

export function defineValue(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

export function normalizeNoteMetadata(
  input: Record<string, unknown>,
  omitTopUndefined = false,
): Record<string, unknown> {
  const ancestors = new Set<object>();
  function fail(path: NoteIssue['path']): never {
    throw new NoteValidationError('INVALID_NOTE_METADATA', [
      { path, message: 'Value must be representable as JSON' },
    ]);
  }

  function visit(value: unknown, path: NoteIssue['path']): unknown {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value instanceof Date) {
      if (!Number.isFinite(value.getTime())) return fail(path);

      return value.toISOString();
    }

    if (!value || typeof value !== 'object' || ancestors.has(value)) return fail(path);
    const prototype: unknown = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null)
      return fail(path);
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        return Array.from({ length: value.length }, (_, i) => {
          const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
          if (!descriptor || !('value' in descriptor)) return fail([...path, i]);

          return visit(descriptor.value, [...path, i]);
        });
      }

      const result: Record<string, unknown> = {};
      for (const key of Reflect.ownKeys(value)) {
        if (typeof key !== 'string') return fail(path);
        const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
        if (!descriptor.enumerable) continue;
        if (!('value' in descriptor)) return fail([...path, key]);
        if (omitTopUndefined && path.length === 0 && descriptor.value === undefined) continue;
        defineValue(result, key, visit(descriptor.value, [...path, key]));
      }

      return result;
    } finally {
      ancestors.delete(value);
    }
  }

  return visit(input, []) as Record<string, unknown>;
}

export function serializeNoteYaml(frontmatter: Record<string, unknown>, body: string): string {
  const clean = normalizeNoteMetadata(frontmatter, true);

  // gray-matter uses Object.assign({}, data). Keep reserved own keys out of that copy;
  // the YAML engine serializes the original safe dictionary instead.
  return matter.stringify(
    { content: body.trim() + '\n' },
    {},
    {
      language: 'yaml',
      engines: {
        yaml: {
          parse: parseYaml,
          stringify: () =>
            Object.keys(clean).length
              ? dump(clean, { schema: DEFAULT_SCHEMA, indent: 2, noRefs: true, skipInvalid: false })
              : '# Empty frontmatter\n',
        },
        javascript: { parse: invalidFrontmatter },
        json: { parse: invalidFrontmatter },
      },
    },
  );
}
