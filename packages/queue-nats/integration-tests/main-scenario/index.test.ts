import { randomUUID } from 'crypto';
import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { jetstreamManager } from '@nats-io/jetstream';
import { connect } from '@nats-io/transport-node';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute } from '../../../../integration-tests/helpers.js';
import { NATS_URL, assertNatsIsReachable } from '../nats.js';

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });
  const env = { NATS_URL };
  // A stream and subjects of its own for this run: the server of the tests may be shared
  const run = randomUUID();
  const stream = `SCENARIO_${run.replaceAll('-', '')}`;
  const subjectPrefix = `scenario.${run}`;

  // What a test asks the server directly
  async function withManager<T>(use: (manager: Awaited<ReturnType<typeof jetstreamManager>>) => Promise<T>) {
    const connection = await connect({ servers: NATS_URL });
    try {
      return await use(await jetstreamManager(connection));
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
    await assertNatsIsReachable();
    await sandbox.init();
  });

  afterAll(async () => {
    await withManager((manager) => manager.streams.delete(stream).catch(() => false));
    await sandbox.clear();
  });

  it('should install correctly, create its configuration file and make itself the adapter of the queues', async () => {
    // "--yes": the adapter of the application is replaced
    const { stdout, exitCode } = await execute(sandbox, 'install', [
      '@alliage/queue-nats',
      '--env=development',
      '--yes',
    ]);

    expect(exitCode).toBe(0);
    expect(fs.readFileSync(`${sandbox.getPath()}/config/queue-nats.yaml`).toString()).toEqual(
      fs.readFileSync(`${__dirname}/../../base-files/config.yaml`).toString(),
    );
    expect(fs.readFileSync(`${sandbox.getPath()}/config/queue.yaml`).toString()).toContain(
      'adapter: nats\n',
    );
    expect(stdout).toContain('Install its client next to it (@nats-io/transport-node and @nats-io/jetstream)');
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/queue-nats': expect.objectContaining({
          module: '@alliage/queue-nats',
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

    fs.writeFileSync(
      `${sandbox.getPath()}/config/queue-nats.yaml`,
      `servers: "$(NATS_URL)"\nstream: ${stream}\nsubjectPrefix: ${subjectPrefix}\n`,
    );
  });

  it('should create its stream and send jobs that wait in JetStream when nothing processes them', async () => {
    const { stdout, exitCode } = await execute(sandbox, 'run', ['send', '--env=development'], env);

    // The option of JetStream the last two were sent with made one job of them
    expect(stdout).toEqual('sent 4 jobs: 3 waiting in JetStream\n');
    expect(exitCode).toBe(0);
  });

  it('should process, in another process, the jobs that were waiting, and retry the one that fails', async () => {
    const worker = work();
    await worker.waitFor('[processed] welcome john #2');
    await worker.waitFor('[processed] welcome jane #1');
    await worker.waitFor('[processed] welcome vip #1');

    expect(await worker.stop()).toBe(0);
    expect(worker.lines().filter((line) => line.startsWith('[processed]')).sort()).toEqual([
      'welcome jane #1 tenant=none',
      'welcome john #2 tenant=none',
      // The header it was sent with, read from the message of JetStream
      'welcome vip #1 tenant=acme',
    ].map((line) => `[processed] ${line}`));
  });

  it('should finish the job in progress before it stops', async () => {
    const worker = work();
    await execute(sandbox, 'run', ['send', 'slow', '--env=development'], env);
    await worker.waitFor('[started] slow #1');

    expect(await worker.stop()).toBe(0);
    expect(worker.lines().at(-1)).toEqual('[processed] welcome slow #1 tenant=none');
  });

  it('should keep a job that was rejected on a subject of its own, with the reason', async () => {
    const worker = work();
    await execute(sandbox, 'run', ['send', 'broken', '--env=development'], env);
    // The three attempts of the queue
    await worker.waitFor('[started] nobody #3');
    const message = await withManager(async (manager) => {
      for (;;) {
        const failed = await manager.streams
          .getMessage(stream, { last_by_subj: `${subjectPrefix}.emails.failed` })
          .catch(() => null);
        if (failed) {
          return failed;
        }
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
      }
    });
    await worker.stop();

    expect(message.json()).toEqual({ to: 'nobody', failures: 9 });
    expect(message.header.get('Job-Name')).toEqual('welcome');
    expect(message.header.get('Job-Attempt')).toEqual('3');
    expect(message.header.get('Job-Error')).toEqual('Mail server unreachable');
  });
});
