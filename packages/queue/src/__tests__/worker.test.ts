/* eslint-disable max-classes-per-file */
import { BranchState } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { Delivery, MemoryQueueAdapter } from '../adapter';
import { JobSchema } from '../definition';
import {
  DuplicateJobProcessorError,
  InvalidJobDataError,
  MissingJobProcessorError,
  UnknownJobError,
  UnknownQueueError,
  UnrecoverableJobError,
} from '../errors';
import {
  QueueJobFailedEvent,
  QueueJobPostProcessEvent,
  QueueJobPreProcessEvent,
  QueueWorkerPostStartEvent,
  QueueWorkerPreStartEvent,
} from '../events';
import { Job } from '../job';
import { AbstractJobProcessor } from '../processor';
import { QueueManager } from '../queue';
import { QueueWorker } from '../worker';

describe('queue/worker', () => {
  describe('QueueWorker', () => {
    // Everything that happens, in order
    let calls: string[];
    // What processing a job does, by job name
    let behaviours: Record<string, (job: Job) => unknown>;

    // A processor whose one method is given the jobs of these names, or the others without names
    const createProcessor = (
      label: string,
      queue: string,
      jobNames: (string | undefined)[] = [undefined],
      schema?: JobSchema,
    ) => {
      const processor = new (class extends AbstractJobProcessor {
        static label = label;

        process = vi.fn(async (job: Job) => {
          calls.push(`${label}(${job.name}#${job.attempt})`);
          return behaviours[job.name]?.(job) ?? `${label} done`;
        });
      })();
      jobNames.forEach((name) =>
        processor.addHandler({ queue, name, schema, handle: processor.process }),
      );
      return processor;
    };

    const queues = {
      emails: { concurrency: 2, retry: { attempts: 3, delay: 1000, multiplier: 2 } },
      reports: { concurrency: 1, retry: { attempts: 1, delay: 0, multiplier: 1 } },
      idle: { concurrency: 1, retry: { attempts: 1, delay: 0, multiplier: 1 } },
    };
    const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
    const jobLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const loggers = { getLogger: vi.fn(() => jobLog), bind: vi.fn() };
    let eventManager: EventManager;
    let adapter: MemoryQueueAdapter;
    let manager: QueueManager;
    let welcome: ReturnType<typeof createProcessor>;
    let otherEmails: ReturnType<typeof createProcessor>;
    let reports: ReturnType<typeof createProcessor>;
    // The events emitted, in order
    let events: any[];

    const createWorker = (processors: AbstractJobProcessor[] = [welcome, otherEmails, reports]) =>
      new QueueWorker(manager, processors, eventManager, log as any, loggers as any);
    const send = (queue: string, name: string, data: unknown = null) =>
      manager.get(queue).send(name, data);
    const emitted = () => events.map((event) => event.getType().split('/').pop());

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      [...Object.values(log), ...Object.values(jobLog), loggers.bind, loggers.getLogger].forEach(
        (mock) => mock.mockClear(),
      );
      calls = [];
      behaviours = {};
      events = [];
      eventManager = new EventManager();
      [
        QueueWorkerPreStartEvent,
        QueueWorkerPostStartEvent,
        QueueJobPreProcessEvent,
        QueueJobPostProcessEvent,
        QueueJobFailedEvent,
      ].forEach((event) => eventManager.on(event, (e: unknown) => void events.push(e)));
      adapter = new MemoryQueueAdapter();
      manager = new QueueManager(
        { adapter: 'memory', queues },
        [adapter],
        eventManager,
        { debug: vi.fn() } as any,
      );
      welcome = createProcessor('welcome', 'emails', ['welcome', 'reminder']);
      otherEmails = createProcessor('others', 'emails');
      reports = createProcessor('reports', 'reports', ['monthly']);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe('#start', () => {
      it('should consume every queue that has a processor, with the concurrency of its configuration', async () => {
        const consume = vi.spyOn(adapter, 'consume');
        await createWorker().start();

        expect(consume.mock.calls.map(([queue, options]) => [queue, options])).toEqual([
          ['emails', { concurrency: 2 }],
          ['reports', { concurrency: 1 }],
        ]);
        expect(emitted()).toEqual(['PRE_START', 'POST_START', 'PRE_START', 'POST_START']);
        expect(events[1].getQueue()).toEqual('emails');
        expect(events[1].getConcurrency()).toBe(2);
        expect(log.info.mock.calls).toEqual([
          ['Worker started', { queue: 'emails', concurrency: 2, adapter: 'memory' }],
          ['Worker started', { queue: 'reports', concurrency: 1, adapter: 'memory' }],
        ]);
      });

      it('should only consume the queues it is given', async () => {
        const consume = vi.spyOn(adapter, 'consume');
        await createWorker().start(['reports']);

        expect(consume.mock.calls.map(([queue]) => queue)).toEqual(['reports']);
      });

      it('should consume with the concurrency a listener of PRE_START set', async () => {
        const consume = vi.spyOn(adapter, 'consume');
        eventManager.on(QueueWorkerPreStartEvent, (event) => void event.setConcurrency(10));
        await createWorker().start(['emails']);

        expect(consume.mock.calls[0][1]).toEqual({ concurrency: 10 });
        expect(events[1].getConcurrency()).toBe(10);
        expect(log.info).toHaveBeenCalledWith(
          'Worker started',
          expect.objectContaining({ concurrency: 10 }),
        );
      });

      it('should warn when there is no processor at all', async () => {
        const consume = vi.spyOn(adapter, 'consume');
        await createWorker([]).start();

        expect(consume).not.toHaveBeenCalled();
        expect(log.warn).toHaveBeenCalledWith('No job processor: there is nothing to work on');
      });

      it('should fail for a queue the configuration does not declare', async () => {
        await expect(createWorker().start(['emials'])).rejects.toThrow(UnknownQueueError);
        await expect(
          createWorker([createProcessor('lost', 'emials')]).start(),
        ).rejects.toThrow(UnknownQueueError);
      });

      it('should fail for a queue it is given that has no processor', async () => {
        await expect(createWorker().start(['idle'])).rejects.toThrow(MissingJobProcessorError);
      });

      it('should fail before consuming anything when two processors take the same jobs of a queue', async () => {
        const consume = vi.spyOn(adapter, 'consume');
        const sameName = createProcessor('again', 'emails', ['other', 'reminder']);
        const alsoOthers = createProcessor('fallback', 'emails');

        await expect(createWorker([welcome, sameName]).start()).rejects.toThrow(
          DuplicateJobProcessorError,
        );
        await expect(createWorker([welcome, sameName]).start()).rejects.toThrow(
          'both process the "reminder" jobs of the queue "emails"',
        );
        await expect(createWorker([otherEmails, alsoOthers]).start()).rejects.toThrow(
          'both process the jobs without a method of their own of the queue "emails"',
        );
        expect(consume).not.toHaveBeenCalled();
      });
    });

    describe('a job', () => {
      it('should go to the processor that names it, or else to the one that takes the others', async () => {
        await createWorker().start();
        await send('emails', 'welcome');
        await send('emails', 'newsletter');
        await send('reports', 'monthly');
        await vi.runAllTimersAsync();

        expect(calls.sort()).toEqual([
          'others(newsletter#1)',
          'reports(monthly#1)',
          'welcome(welcome#1)',
        ]);
      });

      it('should be given to its processor between PRE_PROCESS and POST_PROCESS, then acknowledged', async () => {
        await createWorker().start(['emails']);
        events = [];
        const id = await send('emails', 'welcome', { to: 'jane' });
        vi.advanceTimersByTime(0);
        behaviours.welcome = () => {
          vi.advanceTimersByTime(40);
          return { sent: true };
        };
        await vi.runAllTimersAsync();

        const job = {
          id,
          name: 'welcome',
          data: { to: 'jane' },
          attempt: 1,
          queue: 'emails',
          native: expect.objectContaining({ id }),
        };
        expect(welcome.process).toHaveBeenCalledWith(job);
        expect(emitted()).toEqual(['PRE_PROCESS', 'POST_PROCESS']);
        expect(events[0].getJob()).toEqual(job);
        expect(events[0].getProcessor()).toBe(welcome);
        expect(events[1].getJob()).toEqual(job);
        expect(events[1].getProcessor()).toBe(welcome);
        expect(events[1].getResult()).toEqual({ sent: true });
        expect(adapter.getRejectedJobs()).toEqual([]);
        expect(loggers.getLogger).toHaveBeenCalledWith('queue.job');
        expect(jobLog.info).toHaveBeenCalledWith('Job completed', {
          jobId: id,
          queue: 'emails',
          name: 'welcome',
          attempt: 1,
          durationMs: 40,
        });
      });

      it('should be processed in a branch of its own, with its id bound to the logs', async () => {
        const state = new BranchState<string | undefined>(undefined);
        const seen: (string | undefined)[] = [];
        behaviours.welcome = async (job) => {
          state.set(job.data as string);
          await new Promise((resolve) => {
            setTimeout(resolve, 10);
          });
          seen.push(state.get());
        };
        await createWorker().start(['emails']);
        const first = await send('emails', 'welcome', 'first');
        const second = await send('emails', 'welcome', 'second');
        await vi.runAllTimersAsync();

        expect(seen.sort()).toEqual(['first', 'second']);
        expect(state.get()).toBeUndefined();
        expect(loggers.bind.mock.calls).toEqual([[{ jobId: first }], [{ jobId: second }]]);
      });
    });

    describe('a job whose data a schema describes', () => {
      // Accepts { to: string }, and gives it back with the name in upper case
      const schema: JobSchema = {
        '~standard': {
          version: 1,
          vendor: 'test',
          validate: (value) =>
            typeof (value as { to?: unknown })?.to === 'string'
              ? { value: { to: (value as { to: string }).to.toUpperCase() } }
              : { issues: [{ message: 'Expected a string', path: ['to'] }] },
        },
      };

      it('should be given to its method with what the schema makes of its data', async () => {
        const typed = createProcessor('typed', 'emails', ['welcome'], schema);
        await createWorker([typed]).start();
        events = [];
        await send('emails', 'welcome', { to: 'jane', extra: true });
        await vi.runAllTimersAsync();

        expect(typed.process).toHaveBeenCalledWith(expect.objectContaining({ data: { to: 'JANE' } }));
        expect(emitted()).toEqual(['PRE_PROCESS', 'POST_PROCESS']);
        expect(events[0].getJob().data).toEqual({ to: 'JANE' });
      });

      it('should be rejected at once, without being processed, when its data does not match', async () => {
        const typed = createProcessor('typed', 'emails', ['welcome'], schema);
        await createWorker([typed]).start();
        events = [];
        await send('emails', 'welcome', { to: 42 });
        await vi.runAllTimersAsync();

        expect(typed.process).not.toHaveBeenCalled();
        expect(emitted()).toEqual(['FAILED']);
        expect(events[0].getRetry()).toBe(false);
        expect(events[0].getError()).toBeInstanceOf(InvalidJobDataError);
        expect(events[0].getError().message).toEqual(
          'Invalid data for the "welcome" job of the queue "emails": to: Expected a string',
        );
        expect(adapter.getRejectedJobs()).toHaveLength(1);
      });
    });

    describe('a job that fails', () => {
      const failing = (error: unknown = new Error('unreachable')) => {
        behaviours.welcome = () => {
          throw error;
        };
      };

      it('should be retried after the delay of its queue, multiplied after each attempt, then rejected', async () => {
        const error = new Error('unreachable');
        failing(error);
        await createWorker().start(['emails']);
        events = [];
        const id = await send('emails', 'welcome');

        await vi.advanceTimersByTimeAsync(999);
        expect(calls).toEqual(['welcome(welcome#1)']);
        await vi.advanceTimersByTimeAsync(1);
        expect(calls).toEqual(['welcome(welcome#1)', 'welcome(welcome#2)']);
        await vi.advanceTimersByTimeAsync(1999);
        expect(calls).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(1);
        expect(calls).toEqual(['welcome(welcome#1)', 'welcome(welcome#2)', 'welcome(welcome#3)']);
        await vi.runAllTimersAsync();
        expect(calls).toHaveLength(3);

        const failures = events.filter((event) => event instanceof QueueJobFailedEvent);
        expect(failures.map((event) => [event.getRetry(), event.getDelay()])).toEqual([
          [true, 1000],
          [true, 2000],
          [false, 4000],
        ]);
        expect(failures[0].getJob()).toEqual(expect.objectContaining({ id, attempt: 1 }));
        expect(failures[0].getError()).toBe(error);
        expect(adapter.getRejectedJobs()).toEqual([expect.objectContaining({ id, attempt: 3, error })]);

        const fields = { jobId: id, queue: 'emails', name: 'welcome' };
        expect(jobLog.warn.mock.calls).toEqual([
          ['Job failed, to be retried', { ...fields, attempt: 1, durationMs: 0, delayMs: 1000, error }],
          ['Job failed, to be retried', { ...fields, attempt: 2, durationMs: 0, delayMs: 2000, error }],
        ]);
        expect(jobLog.error.mock.calls).toEqual([
          ['Job failed', { ...fields, attempt: 3, durationMs: 0, error }],
        ]);
        expect(jobLog.info).not.toHaveBeenCalled();
      });

      it('should be rejected at once when its queue gives it one attempt', async () => {
        behaviours.monthly = () => {
          throw new Error('unreachable');
        };
        await createWorker().start(['reports']);
        await send('reports', 'monthly');
        await vi.runAllTimersAsync();

        expect(calls).toEqual(['reports(monthly#1)']);
        expect(adapter.getRejectedJobs()).toHaveLength(1);
      });

      it('should be rejected at once when its processor says it cannot be recovered', async () => {
        failing(new UnrecoverableJobError('invalid address'));
        await createWorker().start(['emails']);
        await send('emails', 'welcome');
        await vi.runAllTimersAsync();

        expect(calls).toEqual(['welcome(welcome#1)']);
        expect(adapter.getRejectedJobs()).toHaveLength(1);
      });

      it('should be rejected at once when no processor takes it', async () => {
        await createWorker([welcome]).start(['emails']);
        events = [];
        await send('emails', 'newsletter');
        await vi.runAllTimersAsync();

        expect(emitted()).toEqual(['FAILED']);
        expect(events[0].getRetry()).toBe(false);
        expect(events[0].getError()).toBeInstanceOf(UnknownJobError);
        expect(adapter.getRejectedJobs()[0].error.message).toEqual(
          'No job processor for the "newsletter" jobs of the queue "emails"',
        );
      });

      it('should make an error of what is thrown that is not one', async () => {
        failing('a string');
        await createWorker().start(['emails']);
        events = [];
        await send('emails', 'welcome');
        await vi.advanceTimersByTimeAsync(0);

        expect(events.at(-1).getError()).toEqual(new Error('a string'));
      });

      it('should fail as well when a listener of PRE_PROCESS or POST_PROCESS throws', async () => {
        const error = new Error('listener');
        eventManager.on(QueueJobPostProcessEvent, () => {
          throw error;
        });
        await createWorker().start(['emails']);
        events = [];
        await send('emails', 'welcome');
        await vi.advanceTimersByTimeAsync(0);

        expect(emitted()).toEqual(['PRE_PROCESS', 'POST_PROCESS', 'FAILED']);
        expect(events[2].getError()).toBe(error);
        expect(events[2].getRetry()).toBe(true);
      });

      it('should become what a listener of FAILED decided: retried or not, and when', async () => {
        failing();
        eventManager.on(QueueJobFailedEvent, (event) => {
          if (event.getJob().attempt === 1) {
            event.setDelay(50);
          } else {
            event.setRetry(false);
          }
        });
        await createWorker().start(['emails']);
        await send('emails', 'welcome');

        await vi.advanceTimersByTimeAsync(50);
        expect(calls).toEqual(['welcome(welcome#1)', 'welcome(welcome#2)']);
        await vi.runAllTimersAsync();
        expect(calls).toHaveLength(2);
        expect(adapter.getRejectedJobs()).toHaveLength(1);
        expect(jobLog.warn).toHaveBeenCalledWith(
          'Job failed, to be retried',
          expect.objectContaining({ delayMs: 50 }),
        );
      });

      it('should still be retried as its queue says when a listener of FAILED throws', async () => {
        const listenerError = new Error('listener');
        failing();
        eventManager.on(QueueJobFailedEvent, () => {
          throw listenerError;
        });
        await createWorker().start(['emails']);
        const id = await send('emails', 'welcome');
        await vi.advanceTimersByTimeAsync(1000);

        expect(calls).toEqual(['welcome(welcome#1)', 'welcome(welcome#2)']);
        expect(jobLog.error).toHaveBeenCalledWith('Job failure listener failed', {
          jobId: id,
          queue: 'emails',
          name: 'welcome',
          attempt: 1,
          error: listenerError,
        });
      });
    });

    describe('an adapter that cannot be told what became of a job', () => {
      const brokenOutcome = (outcome: keyof Pick<Delivery, 'ack' | 'retry' | 'reject'>) => {
        const error = new Error('connection lost');
        const consume = adapter.consume.bind(adapter);
        vi.spyOn(adapter, 'consume').mockImplementation((queue, options, handle) =>
          consume(queue, options, (delivery) =>
            handle({
              ...delivery,
              [outcome]: () => {
                throw error;
              },
            }),
          ),
        );
        return error;
      };

      it.each([
        ['acknowledged', 'ack', () => {}],
        [
          'retried',
          'retry',
          () => {
            behaviours.welcome = () => {
              throw new Error('unreachable');
            };
          },
        ],
        [
          'rejected',
          'reject',
          () => {
            behaviours.welcome = () => {
              throw new UnrecoverableJobError('for good');
            };
          },
        ],
      ] as const)('should log it, and never reject, for a job that cannot be %s', async (_, outcome, prepare) => {
        const error = brokenOutcome(outcome);
        prepare();
        await createWorker().start(['emails']);
        const id = await send('emails', 'welcome');
        await vi.runAllTimersAsync();

        expect(jobLog.error).toHaveBeenLastCalledWith('Job outcome not delivered', {
          jobId: id,
          queue: 'emails',
          name: 'welcome',
          attempt: 1,
          error,
        });
        expect(jobLog.info).not.toHaveBeenCalled();
        expect(jobLog.warn).not.toHaveBeenCalled();
      });
    });
  });
});
