import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute, withFile } from '../../../../integration-tests/helpers.js';

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });
  const cacheConfig = (store: string) => `store: ${store}\nttl: 5000\nmemory:\n  maxEntries: 10\n`;
  const result = { greeting: 'hello', deleted: null, users: [{ name: 'Jane' }, { name: 'Jane' }] };

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  it('should install correctly and create its configuration file', async () => {
    const { exitCode } = await execute(sandbox, 'install', ['@alliage/cache', '--env=development']);

    expect(exitCode).toBe(0);
    expect(fs.readFileSync(`${sandbox.getPath()}/config/cache.yaml`).toString()).toEqual(
      fs.readFileSync(`${__dirname}/../../base-files/config.yaml`).toString(),
    );
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/cache': expect.objectContaining({
          module: '@alliage/cache',
          deps: [
            '@alliage/config-loader',
            '@alliage/di',
            '@alliage/lifecycle',
            '@alliage/module-installer',
            '@alliage/logger',
          ],
          envs: [],
        }),
      }),
    );
  });

  it('should cache in memory with the configuration it was installed with', async () => {
    const { stdout, exitCode } = await execute(sandbox, 'run', ['cache', '--env=development']);

    // The second lookup of the user was answered by the cache
    expect(JSON.parse(stdout)).toEqual({ ...result, computations: 1 });
    expect(exitCode).toBe(0);
  });

  it('should use the store of the application the configuration names, with its default TTL', async () => {
    await withFile(sandbox, 'config/cache.yaml', cacheConfig('recording'), async () => {
      const { stdout, exitCode } = await execute(sandbox, 'run', ['cache', '--env=development']);
      const lines = stdout.trim().split('\n');

      expect(lines.slice(0, -1)).toEqual([
        '[store] greeting for 5000ms',
        '[store] deleted for 5000ms',
        '[store] user for 1000ms',
      ]);
      expect(JSON.parse(lines.at(-1) as string)).toEqual({ ...result, computations: 1 });
      expect(exitCode).toBe(0);
    });
  });

  it('should fail when no store has the name of the configuration', async () => {
    await withFile(sandbox, 'config/cache.yaml', cacheConfig('unknown'), async () => {
      const { stderr, exitCode } = await execute(sandbox, 'run', ['cache', '--env=development']);

      expect(stderr).toContain(
        'Unknown cache store "unknown". Available stores: memory, recording. Please check the "store" option of "config/cache.yaml"',
      );
      expect(exitCode).not.toBe(0);
    });
  });
});
