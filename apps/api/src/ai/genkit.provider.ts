import { Inject, Injectable, type OnApplicationShutdown, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Genkit } from 'genkit';
import type { googleAI } from '@genkit-ai/google-genai';

export const GENKIT_AI = Symbol('GENKIT_AI');
export const GENKIT_EMBEDDER = Symbol('GENKIT_EMBEDDER');
export type ConfiguredEmbedder = ReturnType<typeof googleAI.embedder>;
const signals = ['SIGINT', 'SIGTERM'] as const;
type ListenerSnapshot = Record<(typeof signals)[number], NodeJS.SignalsListener[]>;
export function removeSdkShutdownListeners(before: ListenerSnapshot): void {
  const added = signals.map((signal) =>
    process.listeners(signal).filter((listener) => !before[signal].includes(listener)),
  );
  if (added.some((list) => list.length !== 1) || added[0][0] !== added[1][0])
    throw new Error('Unexpected Genkit shutdown integration');
  for (const signal of signals) process.removeListener(signal, added[0][0]);
}

let runtime:
  Promise<{ genkit: typeof import('genkit').genkit; googleAI: typeof googleAI }> | undefined;
export function loadGenkitRuntime() {
  runtime ??= (async () => {
    const before = { SIGINT: process.listeners('SIGINT'), SIGTERM: process.listeners('SIGTERM') };
    const { genkit } = await import('genkit');
    removeSdkShutdownListeners(before);
    const { googleAI } = await import('@genkit-ai/google-genai');

    return { genkit, googleAI };
  })();

  return runtime;
}

export const genkitProvider: Provider<Genkit> = {
  provide: GENKIT_AI,
  inject: [ConfigService],
  useFactory: async (config: ConfigService) => {
    const { genkit, googleAI } = await loadGenkitRuntime();

    return genkit({ plugins: [googleAI({ apiKey: config.getOrThrow<string>('GEMINI_API_KEY') })] });
  },
};
export const embedderProvider: Provider<ConfiguredEmbedder> = {
  provide: GENKIT_EMBEDDER,
  inject: [GENKIT_AI, ConfigService],
  useFactory: async (_ai: Genkit, config: ConfigService) => {
    try {
      const { googleAI } = await loadGenkitRuntime();
      const model = config.getOrThrow<string>('EMBEDDING_MODEL');
      const supported = (value: string): value is `gemini-embedding-${string}` =>
        /^gemini-embedding-.+/.test(value);
      if (!supported(model)) throw new Error('Unsupported embedding model');

      return googleAI.embedder(model);
    } catch {
      await _ai.stopServers();
      throw new Error('Unable to configure embeddings');
    }
  },
};
@Injectable()
export class GenkitLifecycle implements OnApplicationShutdown {
  constructor(@Inject(GENKIT_AI) private readonly ai: Genkit) {}
  async onApplicationShutdown() {
    await this.ai.stopServers();
  }
}
