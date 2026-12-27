import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { connect } from 'amqplib';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute } from '../../../../integration-tests/helpers.js';
import { AMQP_URL, assertRabbitMQIsReachable } from '../rabbitmq.js';

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });
  const env = { AMQP_URL };

  // What a test asks the broker directly
  async function withChannel<T>(use: (channel: Awaited<ReturnType<Awaited<ReturnType<typeof connect>>['createChannel']>>) => Promise<T>) {
    const connection = await connect(AMQP_URL);
    try {
      return await use(await connection.createChannel());
    } finally {
      await connection.close();
    }
  }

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
    await assertRabbitMQIsReachable();
    // The broker of the tests may be shared, and keeps its queues: those of a previous run go
    await withChannel(async (channel) => {
      await channel.deleteQueue('emails');
      await channel.deleteQueue('emails.failed');
    });
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  it('should install correctly, create its configuration file and make itself the adapter of the queues', async () => {
    // "--yes": the adapter of the application is replaced
    const { stdout, exitCode } = await execute(sandbox, 'install', [
      '@alliage/queue-rabbitmq',
      '--env=development',
      '--yes',
    ]);

    expect(exitCode).toBe(0);
    expect(fs.readFileSync(`${sandbox.getPath()}/config/queue-rabbitmq.yaml`).toString()).toEqual(
      fs.readFileSync(`${__dirname}/../../base-files/config.yaml`).toString(),
    );
    expect(fs.readFileSync(`${sandbox.getPath()}/config/queue.yaml`).toString()).toContain(
      'adapter: rabbitmq\n',
    );
    expect(stdout).toContain('Install its client next to it (amqplib)');
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/queue-rabbitmq': expect.objectContaining({
          module: '@alliage/queue-rabbitmq',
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
  });

  it('should send jobs that wait in RabbitMQ when nothing processes them', async () => {
    const { stdout, exitCode } = await execute(sandbox, 'run', ['send', '--env=development'], env);

    expect(stdout).toEqual('sent 3 jobs: 3 waiting in RabbitMQ\n');
    expect(exitCode).toBe(0);
  });

  it('should process, in another process, the jobs that were waiting, and retry the one that fails', async () => {
    const worker = work();
    await worker.waitFor('[processed] welcome john #2');
    await worker.waitFor('[processed] welcome jane #1');
    await worker.waitFor('[processed] welcome vip #1');

    expect(await worker.stop()).toBe(0);
    expect(worker.lines().filter((line) => line.startsWith('[processed]')).sort()).toEqual([
      'welcome jane #1 correlation=none',
      'welcome john #2 correlation=none',
      // The option of amqplib it was sent with, read from the message of amqplib
      'welcome vip #1 correlation=order-42',
    ].map((line) => `[processed] ${line}`));
  });

  it('should finish the job in progress before it stops', async () => {
    const worker = work();
    await execute(sandbox, 'run', ['send', 'slow', '--env=development'], env);
    await worker.waitFor('[started] slow #1');

    expect(await worker.stop()).toBe(0);
    expect(worker.lines().at(-1)).toEqual('[processed] welcome slow #1 correlation=none');
  });

  it('should keep a job that was rejected in a queue of its own, with the reason', async () => {
    const worker = work();
    await execute(sandbox, 'run', ['send', 'broken', '--env=development'], env);
    // The three attempts of the queue
    await worker.waitFor('[started] nobody #3');
    const message = await withChannel(async (channel) => {
      for (;;) {
        const failed = await channel.get('emails.failed', { noAck: true }).catch(() => false as const);
        if (failed) {
          return failed;
        }
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
      }
    });
    await worker.stop();

    expect(JSON.parse(message.content.toString())).toEqual({ to: 'nobody', failures: 9 });
    expect(message.properties.type).toEqual('welcome');
    expect(message.properties.headers).toEqual(
      expect.objectContaining({ 'x-attempt': 3, 'x-error': 'Mail server unreachable' }),
    );
  });
});
