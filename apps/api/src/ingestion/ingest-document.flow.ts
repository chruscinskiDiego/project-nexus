import type { Genkit } from 'genkit';
import {
  ingestDocumentInputSchema,
  ingestionResultSchema,
  type IngestDocumentInput,
  type IngestionResult,
} from '@nexus/shared';
export function createIngestDocumentFlow(
  ai: Genkit,
  handler: (input: IngestDocumentInput) => Promise<IngestionResult>,
) {
  return ai.defineFlow(
    {
      name: 'ingestDocument',
      inputSchema: ingestDocumentInputSchema,
      outputSchema: ingestionResultSchema,
    },
    handler,
  );
}
