import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute, traces, withFile } from '../../../../integration-tests/helpers.js';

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
  # Its concurrency, its attempts and its multiplier are the defaults: 1, 3 and 2
  reports:
    retry:
      delay: 10
`;
  // What the listener of the scenario traced, without what changes from a run to another
  const tracesOf = (stdout: string) =>
    traces(stdout).map((line) => line.replace(/ pid=\d+$/, ''));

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
        'Unknown queue "emials". Queues of "config/queue.yaml": emails, reports. A queue must be declared there before it is used',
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

  describe('Events', () => {
    let stdout = '';
    let exitCode: number | null = null;
    const lines = (prefix: string) =>
      stdout
        .split('\n')
        .filter((line) => line.startsWith(prefix))
        .map((line) => line.slice(prefix.length));
    // The events of one report
    const eventsOf = (title: string) =>
      tracesOf(stdout).filter((line) => line.includes(` ${title} #`) || line.includes(`"${title}"`));

    beforeAll(async () => {
      await withFile(sandbox, 'config/queue.yaml', queueConfig, async () => {
        ({ stdout, exitCode } = await execute(sandbox, 'run', ['reports', '--env=development'], {
          APP_TRACE: '1',
        }));
      });
    });

    it('should tell that a queue is about to be consumed, and consume it with the concurrency the listeners leave', async () => {
      expect(exitCode).toBe(0);
      expect(tracesOf(stdout).filter((line) => line.includes('_START '))).toEqual([
        'PRE_START emails concurrency=2',
        'POST_START emails concurrency=2',
        // The default of a queue the configuration says nothing about
        'PRE_START reports concurrency=1',
        'POST_START reports concurrency=2',
      ]);
      // Three reports took a while and waited together: no more than the listener allowed
      expect(lines('[concurrency] ')).toEqual(['2 reports at most']);
    });

    it('should send a job as the listeners leave it, and tell the id the adapter gave it', async () => {
      const [id] = lines('[sent] ');

      expect(eventsOf('sales').slice(0, 2)).toEqual([
        'PRE_SEND reports build delay=0 data={"title":"sales"}',
        `POST_SEND reports build id=${id} delay=0 data={"title":"sales","requestedBy":"listener"}`,
      ]);
      // The delay a listener gave to a job that had none
      expect(eventsOf('scheduled')[1]).toMatch(
        /^POST_SEND reports build id=\d+ delay=30 data={"title":"scheduled","requestedBy":"listener"}$/,
      );
    });

    it('should refuse a job that cannot be sent, before the adapter gets it', async () => {
      expect(lines('[refused] ')).toEqual([
        'The "build" jobs go through the queue "reports": they cannot be sent to the queue "emails"',
        'The delay of a job must be a positive number of milliseconds',
        // Valid when it was sent: it is what the listeners made of it that is checked
        'Invalid data for the "build" job of the queue "reports": title: Invalid input: expected string, received number',
      ]);
      expect(tracesOf(stdout).filter((line) => /(misrouted|yesterday|tampered)/.test(line))).toEqual([
        'PRE_SEND reports build delay=-1 data={"title":"yesterday"}',
        'PRE_SEND reports build delay=0 data={"title":"tampered"}',
      ]);
    });

    it('should give the job, its processor and what its method returned to the listeners', async () => {
      expect(eventsOf('sales').slice(2)).toEqual([
        'PRE_PROCESS reports build sales #1 processor=ReportProcessor',
        'POST_PROCESS reports build sales #1 result=sales.pdf',
      ]);
      // What the listener added reached the method, which also has the job of its adapter
      expect(lines('build sales ')).toEqual(['#1 for listener (kept as #1)']);
    });

    it('should give each job to the method that names it, in whichever class it is', async () => {
      // A job of the "emails" queue: not the method that takes the jobs no other one names
      expect(lines('digest ')).toEqual(['{"week":12} #1']);
      expect(tracesOf(stdout)).toContain('PRE_PROCESS emails digest - #1 processor=ReportProcessor');
    });

    it('should retry a job as the listeners of its failure decide, whatever the queue allows', async () => {
      expect(eventsOf('limited').filter((line) => line.startsWith('FAILED'))).toEqual([
        'FAILED reports build limited #1 retry=true delay=10 error=Too many reports',
        'FAILED reports build limited #2 retry=true delay=20 error=Too many reports',
        // The last attempt of the queue: the listener gave it two more
        'FAILED reports build limited #3 retry=false delay=40 error=Too many reports',
        'FAILED reports build limited #4 retry=false delay=80 error=Too many reports',
      ]);
      expect(eventsOf('limited').at(-1)).toEqual(
        'POST_PROCESS reports build limited #5 result=limited.pdf',
      );
      expect(lines('build limited ')).toHaveLength(5);
    });

    it('should fail a job when a listener of its processing throws', async () => {
      // Before the method: it never ran
      expect(lines('build blocked ')).toEqual([]);
      expect(eventsOf('blocked').filter((line) => line.startsWith('FAILED'))).toEqual([
        'FAILED reports build blocked #1 retry=true delay=10 error=Reports are frozen',
        'FAILED reports build blocked #2 retry=true delay=20 error=Reports are frozen',
        'FAILED reports build blocked #3 retry=false delay=40 error=Reports are frozen',
      ]);
      // After the method: it ran at each attempt, and the job failed all the same
      expect(lines('build unaudited ')).toHaveLength(3);
      expect(eventsOf('unaudited').filter((line) => !line.includes('_SEND'))).toEqual(
        [1, 2, 3].flatMap((attempt) => [
          `PRE_PROCESS reports build unaudited #${attempt} processor=ReportProcessor`,
          `POST_PROCESS reports build unaudited #${attempt} result=unaudited.pdf`,
          `FAILED reports build unaudited #${attempt} retry=${attempt < 3} delay=${10 * 2 ** (attempt - 1)} error=Audit trail unavailable`,
        ]),
      );
    });

    it('should keep the jobs that failed for good where the adapter keeps them, with the reason', async () => {
      expect(lines('[rejected] ')).toEqual([
        // No method takes it: another attempt would not change that
        'reports archive #1: No job processor for the "archive" jobs of the queue "reports"',
        'reports build #3: Audit trail unavailable',
        // Its listener of failures failed too: the queue decided alone
        'reports build #3: Printer on fire',
        'reports build #3: Reports are frozen',
      ]);
      expect(tracesOf(stdout)).toContain(
        'FAILED reports archive - #1 retry=false delay=10 error=No job processor for the "archive" jobs of the queue "reports"',
      );
    });

    it('should give the adapter the delay and the options of the broker the listeners leave', async () => {
      await withFile(sandbox, 'config/queue.yaml', queueConfig.replace('memory', 'recording'), async () => {
        const result = await execute(sandbox, 'run', ['reports', '--env=development']);

        expect(
          result.stdout.split('\n').filter((line) => line.startsWith('[adapter] reports')),
        ).toEqual([
          '[adapter] reports build delay=0',
          '[adapter] reports build delay=30 native={"label":"scheduled"}',
          ...Array(7).fill('[adapter] reports build delay=0'),
          '[adapter] reports archive delay=0',
        ]);
        expect(result.exitCode).toBe(0);
      });
    });

    it('should log what happens to the jobs, with the id of the job on what the application logs meanwhile', async () => {
      await withFile(sandbox, 'config/queue.yaml', queueConfig, async () => {
        const { stderr } = await execute(sandbox, 'run', ['reports', '--env=development'], {
          LOG_LEVEL: 'debug',
        });
        const records = stderr
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
        const messages = (scope: string) =>
          records.filter((record) => record.scope === scope).map(({ message }) => message);
        const built = records.find(
          (record) => record.scope === 'reports' && record.title === 'sales',
        );

        // The first report that was sent
        expect(built).toEqual(expect.objectContaining({ message: 'Building a report', jobId: '1' }));
        // The adapter is looked for when the first queue is consumed, and closed with the process
        expect(messages('queue')).toEqual([
          'Queue adapter selected',
          'Worker started',
          'Worker started',
          'Queue adapter closed',
        ]);
        // How long each attempt of a job that goes on failing waits for the next one
        expect(
          records
            .filter((record) => record.error?.message === 'Reports are frozen')
            .map(({ level, message, attempt, delayMs }) => [level, message, attempt, delayMs]),
        ).toEqual([
          ['warn', 'Job failed, to be retried', 1, 10],
          ['warn', 'Job failed, to be retried', 2, 20],
          ['error', 'Job failed', 3, undefined],
        ]);
        expect(records.filter(({ message }) => message === 'Job failure listener failed')).toEqual(
          [1, 2, 3].map((attempt) =>
            expect.objectContaining({
              level: 'error',
              scope: 'queue.job',
              queue: 'reports',
              attempt,
              error: expect.objectContaining({ message: 'The listener is jinxed too' }),
            }),
          ),
        );
        // Not what a job holds
        expect(stderr).not.toContain('requestedBy');
      });
    });
  });

  describe('The "queue:work" process', () => {
    /**
     * Starts the worker and gives what it writes, and how to stop it as an orchestrator does
     */
    function work(args: string[]) {
      const { process: child } = sandbox.run(['queue:work', ...args, '--env=development'], {
        env: { APP_TRACE: '1', LOG_LEVEL: 'debug' },
      });
      const output = { stdout: '', stderr: '' };
      child.stdout!.on('data', (chunk) => {
        output.stdout += chunk;
      });
      child.stderr!.on('data', (chunk) => {
        output.stderr += chunk;
      });
      const closed = new Promise<number | null>((resolve) => {
        child.on('close', () => resolve(child.exitCode));
      });
      return {
        output,
        closed,
        waitFor: async (text: string) => {
          while (!output.stdout.includes(text)) {
            await new Promise((resolve) => {
              setTimeout(resolve, 20);
            });
          }
        },
        // The signal goes to the worker itself, whatever wraps it
        stop: () => {
          process.kill(Number(/pid=(\d+)/.exec(output.stdout)![1]), 'SIGTERM');
          return closed;
        },
      };
    }
    const started = (stderr: string) =>
      stderr
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
        .filter(({ scope }) => scope === 'queue')
        .map(({ message, queue }) => (queue ? `${message}: ${queue}` : message));

    it('should work on every queue that has a processor until it is told to stop', async () => {
      await withFile(sandbox, 'config/queue.yaml', queueConfig, async () => {
        const worker = work([]);
        await worker.waitFor('POST_START reports');
        // Nothing was sent, and nothing will be: it waits all the same
        await new Promise((resolve) => {
          setTimeout(resolve, 200);
        });
        expect(await Promise.race([worker.closed, 'running'])).toEqual('running');

        expect(await worker.stop()).toBe(0);
        expect(started(worker.output.stderr)).toEqual([
          'Queue adapter selected',
          'Worker started: emails',
          'Worker started: reports',
          'Queue adapter closed',
        ]);
      });
    });

    it('should only work on the queues it is given', async () => {
      await withFile(sandbox, 'config/queue.yaml', queueConfig, async () => {
        const worker = work(['emails']);
        await worker.waitFor('POST_START emails');

        expect(await worker.stop()).toBe(0);
        expect(tracesOf(worker.output.stdout)).toEqual([
          'PRE_START emails concurrency=2',
          'POST_START emails concurrency=2',
        ]);
        expect(started(worker.output.stderr)).toContain('Worker started: emails');
        expect(started(worker.output.stderr)).not.toContain('Worker started: reports');
      });
    });

    it('should refuse to work on a queue nothing processes', async () => {
      await withFile(sandbox, 'config/queue.yaml', `${queueConfig}  audits: {}\n`, async () => {
        const { message, exitCode } = await failure(['queue:work', 'audits', '--env=development']);

        expect(message).toEqual(
          'No job processor for the queue "audits": there is nothing to work on',
        );
        expect(exitCode).toBe(1);
      });
    });
  });

  describe('An application that cannot work', () => {
    it('should refuse a service that depends on a queue the configuration does not declare', async () => {
      const withoutReports = queueConfig.slice(0, queueConfig.indexOf('  # Its concurrency'));

      await withFile(sandbox, 'config/queue.yaml', withoutReports, async () => {
        // Whatever the process: its services cannot be built
        const { stderr, exitCode } = await execute(sandbox, 'run', ['inline', '--env=development']);

        expect(stderr).toContain(
          'UnknownQueueError: Unknown queue "reports". Queues of "config/queue.yaml": emails. A queue must be declared there before it is used',
        );
        expect(exitCode).toBe(1);
      });
    });

    // A processor the application gets for one test, with a mistake in what its method is given
    const processorOf = (target: string) => `import { AbstractJobProcessor, Process } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import { welcome } from '../jobs.js';

@Service('second_welcome_processor')
export default class SecondWelcomeProcessor extends AbstractJobProcessor {
  @Process(${target})
  sendWelcome() {}
}
`;

    it('should refuse a method given the jobs of a queue the configuration does not declare', async () => {
      await withFile(sandbox, 'config/queue.yaml', queueConfig, () =>
        withFile(
          sandbox,
          'src/services/SecondWelcomeProcessor.ts',
          processorOf("{ ...welcome, queue: 'emials' }"),
          async () => {
            const { message, exitCode } = await failure(['inline', '--env=development']);

            expect(message).toEqual(
              'Unknown queue "emials". Queues of "config/queue.yaml": emails, reports. A queue must be declared there before it is used',
            );
            expect(exitCode).toBe(1);
          },
        ),
      );
    });

    it('should refuse two methods that process the same jobs, before anything is consumed', async () => {
      await withFile(sandbox, 'config/queue.yaml', queueConfig, () =>
        withFile(sandbox, 'src/services/SecondWelcomeProcessor.ts', processorOf('welcome'), async () => {
          const { stdout, stderr, exitCode } = await execute(
            sandbox,
            'run',
            ['inline', '--env=development'],
            { LOG_LEVEL: 'error', APP_TRACE: '1' },
          );

          expect(stderr).toMatch(
            /(SecondWelcomeProcessor and WelcomeProcessor|WelcomeProcessor and SecondWelcomeProcessor) both process the \\"welcome\\" jobs of the queue \\"emails\\". A job goes to one method: please keep one of the two \\"@Process\\"/,
          );
          // No queue was consumed, and no job sent
          expect(traces(stdout)).toEqual([]);
          expect(exitCode).toBe(1);
        }),
      );
    });
  });
});
