import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Genkit } from 'genkit';
import { GENKIT_AI, GENKIT_EMBEDDER, type ConfiguredEmbedder } from './genkit.provider';
export function validateEmbedding(vector: number[]): number {
  if (vector.length !== 768 || vector.some((value) => !Number.isFinite(value)))
    throw new Error('Invalid embedding dimension or components; expected 768 finite values');
  const norm = Math.hypot(...vector);
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Invalid embedding norm');

  return norm;
}

export function normalizeL2(vector: number[]): number[] {
  const norm = validateEmbedding(vector);

  return vector.map((value) => value / norm);
}

export function assertUnitEmbedding(vector: number[]): void {
  if (Math.abs(validateEmbedding(vector) - 1) > 1e-5)
    throw new Error('Invalid embedding normalization');
}

@Injectable()
export class EmbeddingService {
  constructor(
    @Inject(GENKIT_AI) private readonly ai: Genkit,
    @Inject(GENKIT_EMBEDDER) private readonly embedder: ConfiguredEmbedder,
    private readonly config: ConfigService,
  ) {}

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    const size = this.config.getOrThrow<number>('INGESTION_EMBEDDING_BATCH_SIZE');
    for (let offset = 0; offset < texts.length; offset += size) {
      const content = texts.slice(offset, offset + size);
      let result;
      try {
        result = await this.ai.embedMany({
          embedder: this.embedder,
          content,
          options: { outputDimensionality: 768, taskType: 'RETRIEVAL_DOCUMENT' },
        });
      } catch {
        throw new Error('Embedding generation failed');
      }

      if (result.length !== content.length)
        throw new Error('Invalid embedding response cardinality');
      vectors.push(...result.map((item) => normalizeL2(item.embedding)));
    }

    return vectors;
  }

  async embedQuery(query: string): Promise<number[]> {
    let result;
    try {
      result = await this.ai.embed({
        embedder: this.embedder,
        content: query,
        options: { outputDimensionality: 768, taskType: 'RETRIEVAL_QUERY' },
      });
    } catch {
      throw new Error('Embedding generation failed');
    }

    if (result.length !== 1) throw new Error('Invalid query embedding response cardinality');

    return normalizeL2(result[0].embedding);
  }
}
