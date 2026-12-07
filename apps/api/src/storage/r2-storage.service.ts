import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import type { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { StorageEnvironment, StorageObjectSummary } from '@nexus/shared';
import { R2_CLIENT, R2_PRESIGNER } from './storage-client.provider';
import {
  normalizeRelativePath,
  validateUserId,
  shouldIgnoreKey,
  splitUserKey,
} from './storage-key';
import { computeContentHash } from './content-hash';

export interface PutObjectInput {
  userId: string;
  relativePath: string;
  content: string | Buffer;
  contentType?: string;
  createOnly?: boolean;
  ifMatch?: string;
}
export function isStrongStorageEtag(value: unknown): value is string {
  return typeof value === 'string' && /^"[\x21\x23-\x7e\x80-\xff]+"$/.test(value);
}

export class StorageConditionalConflict extends ConflictException {
  constructor(
    createOnly: boolean,
    readonly retrySafe: boolean,
  ) {
    super({
      statusCode: 409,
      code: createOnly ? 'STORAGE_OBJECT_EXISTS' : 'STORAGE_VERSION_CONFLICT',
      message: createOnly ? 'Storage object already exists' : 'Storage object version changed',
    });
  }
}
export class StorageWriteOutcomeError extends ServiceUnavailableException {
  constructor(readonly outcomeUnknown: boolean) {
    super({ statusCode: 503, code: 'STORAGE_UNAVAILABLE', message: 'Storage unavailable' });
  }
}
export interface StorageObjectHead {
  size: number;
  contentType: string | null;
  etag: string | null;
  lastModified: string | null;
}
function unavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException({
    statusCode: 503,
    code: 'STORAGE_UNAVAILABLE',
    message: 'Storage unavailable',
  });
}

function missing(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  if (e.name === 'NoSuchBucket' || e.$metadata?.httpStatusCode === 403) return false;

  return e.name === 'NoSuchKey' || e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404;
}

function sizeOf(size: number | undefined): number {
  if (size === undefined || !Number.isSafeInteger(size) || size < 0) throw unavailable();

  return size;
}

function modifiedAt(date: Date | undefined): string | null {
  if (date === undefined) return null;
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw unavailable();

  return date.toISOString();
}

@Injectable()
export class R2StorageService implements OnModuleDestroy {
  private readonly bucket: string;
  constructor(
    @Inject(R2_CLIENT) private readonly client: S3Client,
    private readonly config: ConfigService<StorageEnvironment>,
    @Inject(R2_PRESIGNER) private readonly presigner: typeof getSignedUrl,
  ) {
    this.bucket = config.getOrThrow('R2_BUCKET_NAME');
  }

  buildKey(userId: string, relativePath: string): string {
    return this.buildUserKey(userId, relativePath);
  }

  private buildUserKey(userId: string, relativePath: string, allowEmpty = false): string {
    try {
      validateUserId(userId);

      return `${userId}/${normalizeRelativePath(relativePath, allowEmpty)}`;
    } catch {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_STORAGE_KEY',
        message: 'Invalid storage key',
      });
    }
  }

  private async execute<T>(action: () => Promise<T>, allowMissing = false): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (allowMissing && missing(error))
        throw new NotFoundException({
          statusCode: 404,
          code: 'STORAGE_OBJECT_NOT_FOUND',
          message: 'Storage object not found',
        });
      const e = error as { $metadata?: { httpStatusCode?: number } } | null;
      if (e?.$metadata?.httpStatusCode === 412)
        throw new ConflictException({
          statusCode: 409,
          code: 'STORAGE_OBJECT_EXISTS',
          message: 'Storage object already exists',
        });
      throw unavailable();
    }
  }

  async putObject(params: PutObjectInput) {
    const r2Key = this.buildUserKey(params.userId, params.relativePath);
    const body = Buffer.from(params.content);
    if (
      (params.createOnly && params.ifMatch !== undefined) ||
      (params.ifMatch !== undefined && !isStrongStorageEtag(params.ifMatch))
    )
      throw new BadRequestException('Invalid storage write condition');
    const write = () =>
      this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: r2Key,
          Body: body,
          ContentType: params.contentType ?? 'text/markdown; charset=utf-8',
          ...(params.createOnly ? { IfNoneMatch: '*' } : {}),
          ...(params.ifMatch !== undefined ? { IfMatch: params.ifMatch } : {}),
        }),
      );
    const result = await (async () => {
      if (!params.createOnly && params.ifMatch === undefined) return this.execute(write);
      try {
        return await write();
      } catch (error) {
        const metadata =
          error && typeof error === 'object' && '$metadata' in error
            ? (error.$metadata as { httpStatusCode?: number; attempts?: number } | undefined)
            : undefined;
        if (metadata?.httpStatusCode === 412)
          throw new StorageConditionalConflict(!!params.createOnly, metadata.attempts === 1);
        const status = metadata?.httpStatusCode;
        const rejected =
          metadata?.attempts === 1 &&
          status !== undefined &&
          status >= 400 &&
          status < 500 &&
          status !== 408 &&
          status !== 429;
        throw new StorageWriteOutcomeError(!rejected);
      }
    })();

    return { r2Key, etag: result.ETag ?? null, contentHash: computeContentHash(body) };
  }

  async getObjectText(userId: string, relativePath: string) {
    const r2Key = this.buildUserKey(userId, relativePath);
    const result = await this.execute(
      () => this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: r2Key })),
      true,
    );
    if (!result.Body) throw unavailable();
    const content = await this.execute(() => result.Body!.transformToString('utf-8'));

    return {
      r2Key,
      content,
      contentType: result.ContentType ?? null,
      etag: result.ETag ?? null,
      lastModified: modifiedAt(result.LastModified),
    };
  }

  async getObjectBuffer(userId: string, relativePath: string): Promise<Buffer> {
    const r2Key = this.buildUserKey(userId, relativePath);
    const result = await this.execute(
      () => this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: r2Key })),
      true,
    );
    if (!result.Body) throw unavailable();

    return Buffer.from(await this.execute(() => result.Body!.transformToByteArray()));
  }

  async headObject(userId: string, relativePath: string): Promise<StorageObjectHead | null> {
    const key = this.buildUserKey(userId, relativePath);
    try {
      const result = await this.execute(
        () => this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key })),
        true,
      );

      return {
        size: sizeOf(result.ContentLength),
        contentType: result.ContentType ?? null,
        etag: result.ETag ?? null,
        lastModified: modifiedAt(result.LastModified),
      };
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  async deleteObject(userId: string, relativePath: string): Promise<void> {
    const key = this.buildUserKey(userId, relativePath);
    try {
      await this.execute(
        () => this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })),
        true,
      );
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
  }

  async listObjects(userId: string, prefix = ''): Promise<StorageObjectSummary[]> {
    const scopedPrefix = this.buildUserKey(userId, prefix, true);
    const ownerPrefix = `${userId}/`;
    const objects: StorageObjectSummary[] = [];
    const seen = new Set<string>();
    let token: string | undefined;
    do {
      const page = await this.execute(() =>
        this.client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: scopedPrefix,
            ContinuationToken: token,
          }),
        ),
      );
      for (const item of page.Contents ?? []) {
        if (!item.Key?.startsWith(scopedPrefix) || !item.Key.startsWith(ownerPrefix))
          throw unavailable();
        try {
          if (shouldIgnoreKey(item.Key)) continue;
          splitUserKey(item.Key);
        } catch {
          throw unavailable();
        }

        objects.push({
          r2Key: item.Key,
          relativePath: item.Key.slice(ownerPrefix.length),
          size: sizeOf(item.Size),
          etag: item.ETag ?? null,
          lastModified: modifiedAt(item.LastModified),
        });
      }

      if (!page.IsTruncated) break;
      token = page.NextContinuationToken;
      if (!token || seen.has(token)) throw unavailable();
      seen.add(token);
    } while (token !== undefined);

    return objects;
  }

  async getPresignedDownloadUrl(
    userId: string,
    relativePath: string,
    expiresInSeconds?: number,
  ): Promise<string> {
    const key = this.buildUserKey(userId, relativePath);
    const ttl =
      expiresInSeconds === undefined
        ? this.config.getOrThrow<number>('R2_PRESIGNED_URL_TTL_SECONDS')
        : expiresInSeconds;
    if (!Number.isInteger(ttl) || ttl < 60 || ttl > 86400)
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_PRESIGNED_TTL',
        message: 'Invalid presigned URL TTL',
      });

    return this.execute(() =>
      this.presigner(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
        expiresIn: ttl,
      }),
    );
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
