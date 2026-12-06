import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { loadGenkitRuntime, removeSdkShutdownListeners } from '../../src/ai/genkit.provider';

test('loader memoizes and preserves listeners; unexpected listener deltas fail closed', async () => {
  const sentinel = () => {};

  process.on('SIGINT', sentinel);
  process.on('SIGTERM', sentinel);
  try {
    const a = loadGenkitRuntime();
    assert.equal(a, loadGenkitRuntime());
    await a;
    assert(process.listeners('SIGINT').includes(sentinel));
    assert(process.listeners('SIGTERM').includes(sentinel));
    const before = { SIGINT: process.listeners('SIGINT'), SIGTERM: process.listeners('SIGTERM') };
    const x = () => {};

    const y = () => {};

    process.on('SIGINT', x);
    process.on('SIGTERM', y);
    try {
      assert.throws(() => removeSdkShutdownListeners(before));
      assert(process.listeners('SIGINT').includes(x));
    } finally {
      process.removeListener('SIGINT', x);
      process.removeListener('SIGTERM', y);
    }
  } finally {
    process.removeListener('SIGINT', sentinel);
    process.removeListener('SIGTERM', sentinel);
  }
});
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  test('Nest awaits asynchronous shutdown for ' + signal, { timeout: 10000 }, async () => {
    const provider = require.resolve('../../src/ai/genkit.provider');
    const code = `require('reflect-metadata');const {Module}=require('@nestjs/common');const {NestFactory}=require('@nestjs/core');const {loadGenkitRuntime,GenkitLifecycle,GENKIT_AI}=require(${JSON.stringify(provider)});(async()=>{const {genkit}=await loadGenkitRuntime();const ai=genkit({plugins:[]});class ClosingPool {async onApplicationShutdown(){await new Promise(r=>setTimeout(r,40));console.log('POOL_CLOSED')}}class Runtime{};Module({providers:[{provide:GENKIT_AI,useValue:ai},GenkitLifecycle,ClosingPool]})(Runtime);const app=await NestFactory.createApplicationContext(Runtime,{logger:false});app.enableShutdownHooks(['SIGINT','SIGTERM']);setInterval(()=>{},1000);console.log('READY')})().catch(()=>process.exit(1));`;
    const child = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    let errors = '';
    const done = new Promise<void>((resolve, reject) => {
      child.on('error', reject);
      child.stdout.on('data', (b) => {
        output += b.toString();
        if (output.includes('READY') && !output.includes('SENT')) {
          output += 'SENT';
          child.kill(signal);
        }
      });
      child.stderr.on('data', (b) => (errors += b.toString()));
      child.on('close', (code, received) => {
        try {
          assert(output.includes('POOL_CLOSED'), errors);
          assert(code === 0 || received === signal, errors);
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
    try {
      await done;
    } finally {
      child.kill('SIGKILL');
    }
  });
test('developer bootstrap closes a created context when enabling shutdown fails', async () => {
  const { startGenkitDev } = await import('../../src/scripts/genkit-dev.js');
  let closed = false;
  await assert.rejects(() =>
    startGenkitDev(async () => ({
      service: {} as import('../../src/scripts/run-ingestion').IngestionRuntime['service'],
      validateUser: async () => {},
      close: async () => {
        closed = true;
      },
      enableShutdownHooks: () => {
        throw new Error('failure');
      },
    })),
  );
  assert(closed);
});
