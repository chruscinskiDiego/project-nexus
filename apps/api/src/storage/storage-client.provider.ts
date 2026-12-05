import { S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ConfigService } from '@nestjs/config';
import type { StorageEnvironment } from '@nexus/shared';

export const R2_CLIENT = Symbol('R2_CLIENT');
export const R2_PRESIGNER = Symbol('R2_PRESIGNER');
export function createR2Client(env: StorageEnvironment): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: env.R2_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

export const r2ClientProvider = {
  provide: R2_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService<StorageEnvironment>) =>
    createR2Client({
      R2_ACCOUNT_ID: config.getOrThrow('R2_ACCOUNT_ID'),
      R2_ACCESS_KEY_ID: config.getOrThrow('R2_ACCESS_KEY_ID'),
      R2_SECRET_ACCESS_KEY: config.getOrThrow('R2_SECRET_ACCESS_KEY'),
      R2_BUCKET_NAME: config.getOrThrow('R2_BUCKET_NAME'),
      R2_ENDPOINT: config.getOrThrow('R2_ENDPOINT'),
      R2_PRESIGNED_URL_TTL_SECONDS: config.getOrThrow('R2_PRESIGNED_URL_TTL_SECONDS'),
    }),
};
export const r2PresignerProvider = { provide: R2_PRESIGNER, useValue: getSignedUrl };
