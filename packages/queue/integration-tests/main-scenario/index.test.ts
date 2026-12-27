import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute, withFile } from '../../../../integration-tests/helpers.js';

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });
  const queueConfig = `adapter: memory
queues:
  emails:
    concurrency: 2
    retry:
      attempts: 3
      delay: 20
      multiplier: 2
`;

  // What a process that fails says about it: the error of the record that tells why it stops
  const failure = async (args: string[]) => {
    const { stderr, exitCode } = await execute(sandbox, 'run', args, { LOG_LEVEL: 'error' });
    const [record] = stderr
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter(({ message }) => message === 'Process stopping');
    return { message: record?.error?.message, exitCode };
  };

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  it('should install correctly and create its configuration file', async () => {
    const { exitCode } = await execute(sandbox, 'install', ['@alliage/queue', '--env=development']);

    expect(exitCode).toBe(0);
    expect(fs.readFileSync(`${sandbox.getPath()}/config/queue.yaml`).toString()).toEqual(
      fs.readFileSync(`${__dirname}/../../base-files/config.yaml`).toString(),
    );
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/queue': expect.objectContaining({
          module: '@alliage/queue',
          deps: [
            '@alliage/config-loader',
            '@alliage/di',
            '@alliage/lifecycle',
            '@alliage/module-installer',
            '@alliage/logger',
            '@alliage/process-manager',
          ],
          envs: [],
        }),
      }),
    );
  });

  it('should give each job to its processor, retry the ones that fail and reject those that go on failing', async () => {
    await withFile(sandbox, 'config/queue.yaml', queueConfig, async () => {
      const { stdout, exitCode } = await execute(sandbox, 'run', ['inline', '--env=development']);

      expect(stdout.trim().split('\n')).toEqual([
        // Not sent: its data does not match the definition it was sent with
        '[refused] Invalid data for the "welcome" job of the queue "emails": to: Invalid input: expected string, received number',
        // What JSON made of the date that was sent
        'newsletter {"sentAt":"1970-01-01T00:00:00.000Z"} #1',
        // Not retried: its processor said it could not be recovered
        'welcome invalid #1',
        'welcome jane #1',
        'welcome john #1',
        'welcome john #2',
        // Rejected after the three attempts of the queue
        'welcome nobody #1',
        'welcome nobody #2',
        'welcome nobody #3',
      ]);
      expect(exitCode).toBe(0);
    });
  });

  it('should tell what became of each job in the logs, under its id', async () => {
    await withFile(sandbox, 'config/queue.yaml', queueConfig, async () => {
      const { stderr } = await execute(sandbox, 'run', ['inline', '--env=development'], {
        LOG_LEVEL: 'info',
      });
      const records = stderr
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
        .filter((record) => record.scope.startsWith('queue'));
      const ofJob = (id: string) =>
        records
          .filter((record) => record.jobId === id)
          .map(({ level, message, attempt }) => [level, message, attempt]);

      expect(records[0]).toEqual(
        expect.objectContaining({
          scope: 'queue',
          message: 'Worker started',
          queue: 'emails',
          concurrency: 2,
          adapter: 'memory',
        }),
      );
      // Sent by its name with data its definition refuses: rejected without being processed
      expect(ofJob('1')).toEqual([['error', 'Job failed', 1]]);
      expect(records.find((record) => record.jobId === '1').error.message).toEqual(
        'Invalid data for the "welcome" job of the queue "emails": to: Invalid input: expected string, received number',
      );
      expect(ofJob('2')).toEqual([['info', 'Job completed', 1]]);
      expect(ofJob('3')).toEqual([
        ['warn', 'Job failed, to be retried', 1],
        ['info', 'Job completed', 2],
      ]);
      expect(ofJob('4')).toEqual([
        ['warn', 'Job failed, to be retried', 1],
        ['warn', 'Job failed, to be retried', 2],
        ['error', 'Job failed', 3],
      ]);
      expect(ofJob('5')).toEqual([['error', 'Job failed', 1]]);
    });
  });

  it('should carry the jobs through an adapter of the application when the configuration names it', async () => {
    await withFile(sandbox, 'config/queue.yaml', queueConfig.replace('memory', 'recording'), async () => {
      const { stdout, exitCode } = await execute(sandbox, 'run', ['inline', '--env=development']);
      const lines = stdout.trim().split('\n');

      expect(lines.filter((line) => line.startsWith('[adapter]'))).toEqual([
        '[adapter] emails welcome delay=0',
        '[adapter] emails welcome delay=0',
        '[adapter] emails welcome delay=0',
        '[adapter] emails welcome delay=0',
        '[adapter] emails welcome delay=0',
        '[adapter] emails newsletter delay=20',
      ]);
      // The jobs were processed, retried and rejected as with any adapter
      expect(
        lines.filter((line) => !line.startsWith('[adapter]') && !line.startsWith('[refused]')),
      ).toHaveLength(8);
      expect(exitCode).toBe(0);
    });
  });

  it('should refuse to work on a queue the configuration does not declare', async () => {
    await withFile(sandbox, 'config/queue.yaml', queueConfig, async () => {
      const { message, exitCode } = await failure(['queue:work', 'emials', '--env=development']);

      expect(message).toEqual(
        'Unknown queue "emials". Queues of "config/queue.yaml": emails. A queue must be declared there before it is used',
      );
      expect(exitCode).toBe(1);
    });
  });

  it('should fail when no adapter has the name of the configuration', async () => {
    await withFile(sandbox, 'config/queue.yaml', queueConfig.replace('memory', 'redis'), async () => {
      const { message, exitCode } = await failure(['inline', '--env=development']);

      expect(message).toContain(
        'Unknown queue adapter "redis". Available adapters: memory, recording.',
      );
      expect(exitCode).toBe(1);
    });
  });
});
