import { Readable } from 'node:stream';

export const storageEnv = {
  R2_ACCOUNT_ID: 'synthetic-account',
  R2_ACCESS_KEY_ID: 'synthetic-access',
  R2_SECRET_ACCESS_KEY: 'synthetic-secret',
  R2_BUCKET_NAME: 'synthetic-vault',
  R2_ENDPOINT: 'https://synthetic-account.r2.cloudflarestorage.com',
  R2_PRESIGNED_URL_TTL_SECONDS: '900',
};
export const ownerA = '11111111-1111-4111-8111-111111111111';
export const ownerB = '22222222-2222-4222-8222-222222222222';
export const noteText = '# Arquitetura — ação\n';
export const binaryContent = Buffer.from([0, 255, 128, 13, 10]);
export function objectBody(content: string | Buffer) {
  const bytes = Buffer.from(content);

  return Object.assign(Readable.from([bytes]), {
    transformToString: async () => bytes.toString('utf8'),
    transformToByteArray: async () => new Uint8Array(bytes),
  });
}

export class FakeS3 {
  calls: { constructor: { name: string }; input: Record<string, unknown> }[] = [];
  responses: unknown[] = [];
  destroyed = false;
  async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
    this.calls.push(command);
    const response = this.responses.shift();
    if (response instanceof Error) throw response;

    return response ?? {};
  }

  destroy() {
    this.destroyed = true;
  }
}
export function s3Error(name: string, status: number) {
  return Object.assign(new Error('synthetic upstream secret must never escape'), {
    name,
    $metadata: { httpStatusCode: status },
  });
}
