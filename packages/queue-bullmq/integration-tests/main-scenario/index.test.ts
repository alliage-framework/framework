import { randomUUID } from 'crypto';
import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { Queue } from 'bullmq';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute, traces } from '../../../../integration-tests/helpers.js';
import { REDIS_URL, assertRedisIsReachable } from '../redis.js';

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });
  const env = { REDIS_URL };
  // Keys of its own for this run: the Redis of the tests may be shared, and is not emptied
  const prefix = `alliage-test-${randomUUID()}`;

  /**
   * Starts the worker and gives what it writes, and how to stop it as an orchestrator does
   */
  function work(extraEnv: Record<string, string> = {}) {
    const { process: child } = sandbox.run(['queue:work', '--env=development'], {
      env: { ...env, ...extraEnv },
    });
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

    fs.appendFileSync(
      `${sandbox.getPath()}/config/queue-bullmq.yaml`,
      // An option of BullMQ for its workers, given to it as it is
      `prefix: ${prefix}\nworkerOptions:\n  lockDuration: 45000\n`,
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

  it('should create the queue and the worker of BullMQ with the options of the configuration, as the listeners leave them', async () => {
    const { stdout } = await execute(sandbox, 'run', ['send', 'broken', '--env=development'], {
      ...env,
      APP_TRACE: '1',
    });
    const worker = work({ APP_TRACE: '1' });
    // The three attempts of the queue
    await worker.waitFor('[started] nobody #3');
    await worker.stop();

    // What the default file of the module keeps of the jobs
    expect(traces(stdout)).toEqual([
      'QUEUE PRE_CREATE emails defaultJobOptions={"removeOnComplete":1000,"removeOnFail":5000}',
    ]);
    // The concurrency is the one of the queue, in "config/queue.yaml"
    expect(traces(worker.lines().join('\n'))).toEqual([
      'WORKER PRE_CREATE emails concurrency=2 lockDuration=45000',
    ]);
    // What the worker and the job of BullMQ say of themselves
    expect(worker.lines()).toContain(
      '[native] worker=alliage-emails concurrency=2 lockDuration=45000 removeOnComplete=1000 removeOnFail=50',
    );
  });

  it('should keep a job that was rejected in the failed jobs of BullMQ, with the reason, whatever attempts BullMQ was given', async () => {
    const queue = new Queue('emails', { connection: { url: REDIS_URL }, prefix });
    try {
      // Added with BullMQ itself, and with attempts of its own: the queue module still decides
      await queue.add('welcome', { to: 'native', failures: 9 }, { attempts: 5 });
      const worker = work();
      await worker.waitFor('[started] native #3');
      const failed = async () =>
        (await queue.getFailed()).map(({ name, data, failedReason, attemptsStarted }) => ({
          name,
          data,
          failedReason,
          attemptsStarted,
        }));
      // The job of the previous test, and this one
      while ((await failed()).length < 2) {
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
      }
      await worker.stop();

      expect((await failed()).sort((a, b) => (a.data.to < b.data.to ? -1 : 1))).toEqual(
        ['native', 'nobody'].map((to) => ({
          name: 'welcome',
          data: { to, failures: 9 },
          failedReason: 'Mail server unreachable',
          attemptsStarted: 3,
        })),
      );
      expect(worker.lines().filter((line) => line.startsWith('[started] native'))).toHaveLength(3);
    } finally {
      await queue.close();
    }
  });
});
