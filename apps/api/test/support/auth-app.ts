import { GENKIT_AI, GENKIT_EMBEDDER } from '../../src/ai/genkit.provider';
import { FakeGenkit } from './ingestion-fixtures';
import type { S3Client } from '@aws-sdk/client-s3';
import { R2_CLIENT } from '../../src/storage/storage-client.provider';
import './install-auth-env';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PG_POOL, createDatabasePool } from '../../src/database/database.provider';
import { configureHttp } from '../../src/configure-http';
export async function createAuthApp(
  databaseUrl: string,
  storageClient?: S3Client,
  ai = new FakeGenkit(),
) {
  const pool = createDatabasePool(databaseUrl);
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PG_POOL)
    .useValue(pool)
    .overrideProvider(GENKIT_AI)
    .useValue(ai)
    .overrideProvider(GENKIT_EMBEDDER)
    .useValue('fake-embedder');
  if (storageClient) builder.overrideProvider(R2_CLIENT).useValue(storageClient);
  const module = await builder.compile();
  const app = module.createNestApplication({ logger: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();

  return {
    app,
    ai,
    pool,
    url,
    jwt: app.get(JwtService),
    request: (path: string, token?: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);

      return fetch(url + path, { ...init, headers, redirect: 'manual' });
    },
  };
}
