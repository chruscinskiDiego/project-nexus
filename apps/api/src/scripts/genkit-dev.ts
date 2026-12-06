import 'reflect-metadata';
import { loadRootEnv } from '@nexus/shared/node';
import { createRuntimeContext, type IngestionRuntime } from './run-ingestion';
export async function startGenkitDev(
  factory: () => Promise<IngestionRuntime> = createRuntimeContext,
) {
  loadRootEnv();
  process.env.GENKIT_REFLECTION_HOST = '127.0.0.1';
  const runtime = await factory();
  try {
    runtime.enableShutdownHooks?.();
    console.log('Genkit ingestion runtime ready');

    return runtime;
  } catch {
    await runtime.close();
    throw new Error('Unable to start Genkit ingestion runtime');
  }
}

if (require.main === module)
  void startGenkitDev().catch(() => {
    console.error('Genkit initialization failed; verify environment configuration');
    process.exitCode = 1;
  });
