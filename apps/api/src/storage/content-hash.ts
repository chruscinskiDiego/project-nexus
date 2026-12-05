import { createHash } from 'node:crypto';

export function computeContentHash(rawContent: string | Buffer): string {
  return createHash('sha256').update(rawContent).digest('hex');
}
