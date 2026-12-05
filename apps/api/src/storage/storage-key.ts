import { z } from 'zod';
import { pathMetadataSchema, storageVaultRootSchema } from '@nexus/shared';

export class StorageKeyError extends Error {
  constructor() {
    super('Invalid storage key');
  }
}
export function validateUserId(userId: string): void {
  if (!z.uuid().safeParse(userId).success) throw new StorageKeyError();
}

export function normalizeRelativePath(path: string, allowEmpty = false): string {
  if (typeof path !== 'string') throw new StorageKeyError();
  const clean = path.replace(/\\/g, '/').replace(/^\/+/, '');
  if ((!allowEmpty && (!clean || clean.endsWith('/'))) || clean.split('/').includes('..'))
    throw new StorageKeyError();

  return clean;
}

export function splitUserKey(r2Key: string, allowDirectory = false) {
  if (typeof r2Key !== 'string') throw new StorageKeyError();
  const slash = r2Key.indexOf('/');
  const userId = r2Key.slice(0, slash);
  validateUserId(userId);
  if (slash < 0) throw new StorageKeyError();
  const relativePath = r2Key.slice(slash + 1);
  if (normalizeRelativePath(relativePath, allowDirectory) !== relativePath)
    throw new StorageKeyError();

  return { userId, relativePath };
}

export function shouldIgnoreKey(key: string): boolean {
  const normalized = key.replace(/\\/g, '/');
  if (normalized.split('/').includes('..')) throw new StorageKeyError();
  const segments = normalized.split('/');
  const filename = segments.at(-1) ?? '';

  return (
    normalized.endsWith('/') ||
    segments.some((part) => part.startsWith('.')) ||
    /\.tmp$/i.test(filename) ||
    /\.conflict/i.test(filename)
  );
}

export function normalizeSlug(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, '-');
}

export function buildVaultRelativePath(relativePath: string, vaultRoot = ''): string {
  if (!storageVaultRootSchema.safeParse(vaultRoot).success) throw new StorageKeyError();
  const clean = normalizeRelativePath(relativePath, true);

  return vaultRoot ? `${vaultRoot}/${clean}` : clean;
}

export function inferMetadataFromKey(
  r2Key: string,
  vaultRoot = '',
): import('@nexus/shared').PathMetadata {
  const { userId, relativePath } = splitUserKey(r2Key);
  if (!storageVaultRootSchema.safeParse(vaultRoot).success) throw new StorageKeyError();
  if (vaultRoot && !relativePath.startsWith(`${vaultRoot}/`)) throw new StorageKeyError();
  const logicalPath = vaultRoot ? relativePath.slice(vaultRoot.length + 1) : relativePath;
  const segments = logicalPath.split('/');
  const filename = segments.at(-1)!;
  const directories = segments.slice(0, -1).map(normalizeSlug);
  const isAttachment = directories[0] === '_anexos';
  const environment = isAttachment ? 'shared' : (directories[0] ?? null);
  const project = ['projetos', 'projects'].includes(directories[1])
    ? (directories[2] ?? null)
    : null;
  const date = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(filename)?.[1] ?? null;

  return pathMetadataSchema.parse({
    userId,
    r2Key,
    relativePath,
    filename,
    environment,
    project,
    isAttachment,
    docType: directories.some((d) => d === 'diario' || d === 'daily') ? 'daily-log' : 'note',
    docDate: date,
  });
}
