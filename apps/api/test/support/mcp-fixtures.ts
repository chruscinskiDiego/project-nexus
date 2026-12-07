import type { McpAuthContext } from '@nexus/shared';
import { FakeS3, objectBody, ownerA, ownerB, s3Error } from './storage-fixtures';
export const mcpContext: McpAuthContext = {
  userId: ownerA,
  tokenId: '33333333-3333-4333-8333-333333333333',
  allowedEnvironments: ['pessoal', 'profissional'],
  permissions: ['read', 'write'],
};
export const otherMcpContext: McpAuthContext = {
  userId: ownerB,
  tokenId: '44444444-4444-4444-8444-444444444444',
  allowedEnvironments: ['pessoal'],
  permissions: ['read'],
};
export function scope(permissions: McpAuthContext['permissions']): McpAuthContext {
  return { ...mcpContext, allowedEnvironments: [...mcpContext.allowedEnvironments], permissions };
}

export const cosineVector = (similarity: number): number[] => [
  similarity,
  Math.sqrt(1 - similarity * similarity),
  ...Array<number>(766).fill(0),
];
export class VersionedS3 extends FakeS3 {
  objects = new Map<string, { content: string; etag: string }>();
  version = 0;
  beforePut?: () => Promise<void>;
  putFault?: Error;
  readFault?: Error;
  async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
    this.calls.push(command);
    const { input } = command;
    const key = String(input.Key);
    if (command.constructor.name === 'GetObjectCommand') {
      if (this.readFault) throw this.readFault;
      const object = this.objects.get(key);
      if (!object) throw s3Error('NoSuchKey', 404);

      return { Body: objectBody(object.content), ETag: object.etag, ContentType: 'text/markdown' };
    }

    if (command.constructor.name === 'PutObjectCommand') {
      await this.beforePut?.();
      if (this.putFault) throw this.putFault;
      const current = this.objects.get(key);
      if (
        (input.IfNoneMatch === '*' && current) ||
        (input.IfMatch && current?.etag !== input.IfMatch)
      )
        throw Object.assign(s3Error('PreconditionFailed', 412), {
          $metadata: { httpStatusCode: 412, attempts: 1 },
        });
      const etag = `"version-${++this.version}"`;
      const content = Buffer.isBuffer(input.Body)
        ? input.Body.toString('utf8')
        : String(input.Body);
      this.objects.set(key, { content, etag });

      return { ETag: etag };
    }

    throw new Error('Unexpected fake storage command');
  }
}
