import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';

export const repositoryRoot = resolve(__dirname, '../../..');
export const rootEnvPath = resolve(repositoryRoot, '.env');

/** Explicit invocation only; importing portable contracts never loads Node helpers. */
export function loadRootEnv(filePath = rootEnvPath): void {
  try {
    loadEnvFile(filePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    // eslint-disable-next-line preserve-caught-error -- Raw environment errors may expose credentials.
    throw new Error('Unable to load environment configuration');
  }
}
