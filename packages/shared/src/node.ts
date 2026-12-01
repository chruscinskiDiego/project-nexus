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
    throw new Error('Unable to load environment configuration');
  }
}
