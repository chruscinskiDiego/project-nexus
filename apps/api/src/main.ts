import 'reflect-metadata';
import { configureHttp } from './configure-http';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { abortOnError: false });
  configureHttp(app);
  app.enableShutdownHooks(['SIGINT', 'SIGTERM']);
  await app.listen(app.get(ConfigService).getOrThrow<number>('PORT'));
}

void bootstrap().catch(() => {
  console.error('API initialization failed; verify environment configuration');
  process.exitCode = 1;
});
