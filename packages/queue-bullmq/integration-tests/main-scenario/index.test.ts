import { randomUUID } from 'crypto';
import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute } from '../../../../integration-tests/helpers.js';
import { REDIS_URL, assertRedisIsReachable } from '../redis.js';

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });
  const env = { REDIS_URL };

  /**
   * Starts the worker and gives what it writes, and how to stop it as an orchestrator does
   */
  function work() {
    const { process: child } = sandbox.run(['queue:work', '--env=development'], { env });
    let stdout = '';
    child.stdout!.on('data', (chunk) => {
      stdout += chunk;
    });
    const closed = new Promise<number | null>((resolve) => {
      child.on('close', () => resolve(child.exitCode));
    });
    return {
      lines: () => stdout.trim().split('\n'),
      waitFor: async (text: string) => {
        while (!stdout.includes(text)) {
          await new Promise((resolve) => {
            setTimeout(resolve, 20);
          });
        }
      },
      stop: () => {
        // The signal goes to the worker itself, whatever wraps it
        process.kill(Number(/pid=(\d+)/.exec(stdout)![1]), 'SIGTERM');
        return closed;
      },
    };
  }

  beforeAll(async () => {
    await assertRedisIsReachable();
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  it('should install correctly, create its configuration file and make itself the adapter of the queues', async () => {
    // "--yes": the adapter of the application is replaced
    const { stdout, exitCode } = await execute(sandbox, 'install', [
      '@alliage/queue-bullmq',
      '--env=development',
      '--yes',
    ]);

    expect(exitCode).toBe(0);
    expect(fs.readFileSync(`${sandbox.getPath()}/config/queue-bullmq.yaml`).toString()).toEqual(
      fs.readFileSync(`${__dirname}/../../base-files/config.yaml`).toString(),
    );
    expect(fs.readFileSync(`${sandbox.getPath()}/config/queue.yaml`).toString()).toContain(
      'adapter: bullmq\n',
    );
    expect(stdout).toContain('Install a Redis client next to it (ioredis)');
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/queue-bullmq': expect.objectContaining({
          module: '@alliage/queue-bullmq',
          deps: [
            '@alliage/config-loader',
            '@alliage/di',
            '@alliage/lifecycle',
            '@alliage/module-installer',
            '@alliage/logger',
            '@alliage/queue',
          ],
          envs: [],
        }),
      }),
    );

    // Keys of its own for this run: the Redis of the tests may be shared, and is not emptied
    fs.appendFileSync(
      `${sandbox.getPath()}/config/queue-bullmq.yaml`,
      `prefix: alliage-test-${randomUUID()}\n`,
    );
  });

  it('should send jobs that wait in Redis when nothing processes them', async () => {
    const { stdout, exitCode } = await execute(sandbox, 'run', ['send', '--env=development'], env);

    // The option of BullMQ one of them was sent with was given to it
    expect(stdout).toEqual('sent 3 jobs: 2 waiting, 1 with a priority\n');
    expect(exitCode).toBe(0);
  });

  it('should process, in another process, the jobs that were waiting, and retry the one that fails', async () => {
    const worker = work();
    await worker.waitFor('[processed] welcome john #2');
    await worker.waitFor('[processed] welcome jane #1');
    await worker.waitFor('[processed] welcome vip #1');

    expect(await worker.stop()).toBe(0);
    expect(worker.lines().filter((line) => line.startsWith('[processed]')).sort()).toEqual([
      'welcome jane #1 priority=none',
      'welcome john #2 priority=none',
      // What the job of BullMQ says of itself
      'welcome vip #1 priority=1',
    ].map((line) => `[processed] ${line}`));
  });

  it('should finish the job in progress before it stops', async () => {
    const worker = work();
    await execute(sandbox, 'run', ['send', 'slow', '--env=development'], env);
    await worker.waitFor('[started] slow #1');

    expect(await worker.stop()).toBe(0);
    expect(worker.lines().at(-1)).toEqual('[processed] welcome slow #1 priority=none');
  });
});
