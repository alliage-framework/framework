import { randomUUID } from 'crypto';
import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { jetstream, jetstreamManager } from '@nats-io/jetstream';
import { connect, headers } from '@nats-io/transport-node';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute, traces } from '../../../../integration-tests/helpers.js';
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
  function work(extraEnv: Record<string, string> = {}) {
    const { process: child } = sandbox.run(['queue:work', '--env=development'], {
      env: { ...env, ...extraEnv },
    });
    let stdout = '';
    let stderr = '';
    child.stdout!.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr!.on('data', (chunk) => {
      stderr += chunk;
    });
    const closed = new Promise<number | null>((resolve) => {
      child.on('close', () => resolve(child.exitCode));
    });
    return {
      lines: () => stdout.trim().split('\n'),
      // What the worker logged, when it was started with a level
      records: () =>
        stderr
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line)),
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
      `servers: "$(NATS_URL)"\nstream: ${stream}\nsubjectPrefix: ${subjectPrefix}\nackWait: 5000\n`,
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

  it('should create its stream and its consumers with what the listeners leave, and the stream only once', async () => {
    const { stdout } = await execute(sandbox, 'run', ['send', 'retried', '--env=development'], {
      ...env,
      APP_TRACE: '1',
    });
    const worker = work({ APP_TRACE: '1' });
    await worker.waitFor('[processed] welcome ringo #2');
    await worker.stop();
    const { streamConfig, consumerConfig } = await withManager(async (manager) => ({
      streamConfig: (await manager.streams.info(stream)).config,
      consumerConfig: (await manager.consumers.info(stream, 'emails')).config,
    }));

    // The stream exists since the first job was sent: it is used as it is
    expect(traces(stdout)).toEqual([]);
    expect(traces(worker.lines().join('\n'))).toEqual(['CONSUMER PRE_CREATE emails durable=emails']);
    expect(streamConfig).toEqual(
      expect.objectContaining({
        description: 'The jobs of the scenario',
        retention: 'workqueue',
        subjects: [`${subjectPrefix}.>`],
      }),
    );
    expect(consumerConfig).toEqual(
      expect.objectContaining({
        description: 'The workers of emails',
        filter_subject: `${subjectPrefix}.emails`,
        // The "ackWait" of the configuration, in nanoseconds
        ack_wait: 5000 * 1e6,
      }),
    );
    // The header the job was sent with followed it to its second attempt
    expect(worker.lines()).toContain('[processed] welcome ringo #2 tenant=globex');
  });

  it('should process the messages something else published, and set aside those that cannot be jobs', async () => {
    // What failed before this test stays on its subject: only what comes after is looked at
    const { last_seq: before } = await withManager(
      async (manager) => (await manager.streams.info(stream)).state,
    );
    // The application itself, with the connection and the subject the adapter gives
    await execute(sandbox, 'run', ['send', 'plain', '--env=development'], env);
    const connection = await connect({ servers: NATS_URL });
    try {
      const client = jetstream(connection);
      const publish = (payload: string, jobHeaders: Record<string, string>) => {
        const messageHeaders = headers();
        Object.entries(jobHeaders).forEach(([name, value]) => messageHeaders.set(name, value));
        return client.publish(`${subjectPrefix}.emails`, payload, { headers: messageHeaders });
      };
      // No id, no attempt. The name of a definition, so validated like its jobs
      await publish(JSON.stringify({ to: 'partner' }), { 'Job-Name': 'welcome' });
      await publish(JSON.stringify({ to: 42 }), { 'Job-Name': 'welcome' });
      await publish('<welcome to="nobody"/>', { 'Job-Name': 'welcome', 'Job-Id': 'not-json' });
    } finally {
      await connection.close();
    }

    const worker = work({ LOG_LEVEL: 'error' });
    await worker.waitFor('[processed] welcome partner #1');
    // Without a name: for the method that names no job
    await worker.waitFor('[other] "" {"event":"signup"} #1');
    const failed = await withManager(async (manager) => {
      const messages: Array<{ payload: string; error: string }> = [];
      let seq = before + 1;
      while (messages.length < 2) {
        const message = await manager.streams
          .getMessage(stream, { seq, next_by_subj: `${subjectPrefix}.emails.failed` })
          .catch(() => null);
        if (message) {
          messages.push({ payload: message.string(), error: message.header.get('Job-Error') });
          seq = message.seq + 1;
        } else {
          await new Promise((resolve) => {
            setTimeout(resolve, 50);
          });
        }
      }
      return messages;
    });
    await worker.stop();

    expect(failed.sort((a, b) => (a.payload < b.payload ? -1 : 1))).toEqual([
      // Never given to a processor: there is nothing to give
      { payload: '<welcome to="nobody"/>', error: 'The payload of the message is not JSON' },
      {
        payload: '{"to":42}',
        error:
          'Invalid data for the "welcome" job of the queue "emails": to: Invalid input: expected string, received number',
      },
    ]);
    expect(worker.records().filter(({ scope }) => scope === 'queue-nats')).toEqual([
      expect.objectContaining({
        level: 'error',
        message: 'NATS message rejected: its payload is not JSON',
        queue: 'emails',
        jobId: 'not-json',
      }),
    ]);
  });

  it('should fail the first job at once when no server can be reached', async () => {
    const { stdout, stderr, exitCode } = await execute(sandbox, 'run', ['send', '--env=development'], {
      // Nothing listens there
      NATS_URL: 'nats://127.0.0.1:1',
      LOG_LEVEL: 'error',
    });
    const [stopping] = stderr
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter(({ message }) => message === 'Process stopping');

    // It did not wait for a server to appear
    expect(stopping.error.message).toEqual('connection refused');
    expect(stdout).toEqual('');
    expect(exitCode).toBe(1);
  });
});
