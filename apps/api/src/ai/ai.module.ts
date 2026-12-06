import { EmbeddingService } from './embedding.service';
import { Module } from '@nestjs/common';
import {
  GENKIT_AI,
  GENKIT_EMBEDDER,
  GenkitLifecycle,
  genkitProvider,
  embedderProvider,
} from './genkit.provider';
@Module({
  providers: [EmbeddingService, genkitProvider, embedderProvider, GenkitLifecycle],
  exports: [EmbeddingService, GENKIT_AI, GENKIT_EMBEDDER],
})
export class AiModule {}
