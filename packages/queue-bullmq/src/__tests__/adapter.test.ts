import { EventManager } from '@alliage/lifecycle';
import { AbstractQueueAdapter, Delivery } from '@alliage/queue';
import { DelayedError, UnrecoverableError } from 'bullmq';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { BULLMQ_ADAPTER_NAME, BullMQQueueAdapter } from '../adapter';
import { BullMQQueuePreCreateEvent, BullMQWorkerPreCreateEvent } from '../events';

// What BullMQ does with Redis is checked by the conformance cases, against a real one
// (../../integration-tests): here is what the adapter asks of BullMQ
const { queues, workers } = vi.hoisted(() => ({ queues: [] as any[], workers: [] as any[] }));

vi.mock('bullmq', async (importOriginal) => ({
  ...(await importOriginal<typeof import('bullmq')>()),
  Queue: class {
    add = vi.fn(async () => ({ id: 'job-1' }));

    close = vi.fn(async () => {});

    constructor(
      public name: string,
      public options: unknown,
    ) {
      queues.push(this);
    }
  },
  Worker: class {
    on = vi.fn();

    close = vi.fn(async () => {});

    constructor(
      public name: string,
      public processor: (job: unknown, token?: string) => Promise<void>,
      public options: unknown,
    ) {
      workers.push(this);
    }
  },
}));

describe('queue-bullmq/adapter', () => {
  describe('BullMQQueueAdapter', () => {
    const connection = { url: 'redis://localhost:6379' };
    const log = { error: vi.fn() };
    let eventManager: EventManager;

    const createAdapter = (config: Record<string, unknown> = {}) =>
      new BullMQQueueAdapter({ connection, ...config }, eventManager, log as any);
    const sendOptions = { delay: 0, native: undefined };

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(1000);
      queues.length = 0;
      workers.length = 0;
      log.error.mockClear();
      eventManager = new EventManager();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should be a queue adapter named "bullmq"', () => {
      const adapter = createAdapter();

      expect(adapter).toBeInstanceOf(AbstractQueueAdapter);
      expect(adapter.getName()).toEqual('bullmq');
      expect(BULLMQ_ADAPTER_NAME).toEqual('bullmq');
    });

    it('should connect to nothing before it is used', () => {
      createAdapter();

      expect(queues).toEqual([]);
      expect(workers).toEqual([]);
    });

    describe('#getQueue', () => {
      it('should create one queue of BullMQ for each name, with the connection of the configuration', async () => {
        const adapter = createAdapter();
        const [emails, again, reports] = await Promise.all([
          adapter.getQueue('emails'),
          adapter.getQueue('emails'),
          adapter.getQueue('reports'),
        ]);

        expect(again).toBe(emails);
        expect(queues).toEqual([emails, reports]);
        expect(emails).toEqual(
          expect.objectContaining({
            name: 'emails',
            options: { connection, defaultJobOptions: undefined },
          }),
        );
      });

      it('should give it the prefix and the default job options of the configuration', async () => {
        const defaultJobOptions = { removeOnComplete: 100 };
        await createAdapter({ prefix: 'app', defaultJobOptions }).getQueue('emails');

        expect(queues[0].options).toEqual({ connection, prefix: 'app', defaultJobOptions });
      });

      it('should create it with the options a listener of PRE_CREATE set', async () => {
        const events: BullMQQueuePreCreateEvent[] = [];
        eventManager.on(BullMQQueuePreCreateEvent, (event) => {
          events.push(event);
          event.setOptions({ ...event.getOptions(), skipVersionCheck: true });
        });
        await createAdapter().getQueue('emails');

        expect(events[0].getQueue()).toEqual('emails');
        expect(queues[0].options).toEqual(
          expect.objectContaining({ connection, skipVersionCheck: true }),
        );
      });
    });

    describe('#send', () => {
      it('should add the job to the queue of BullMQ and return its id', async () => {
        const id = await createAdapter().send(
          'emails',
          { name: 'welcome', data: { to: 'jane' } },
          sendOptions,
        );

        expect(id).toEqual('job-1');
        expect(queues[0].name).toEqual('emails');
        expect(queues[0].add).toHaveBeenCalledWith(
          'welcome',
          { to: 'jane' },
          { delay: 0, attempts: 1 },
        );
      });

      it('should add it with its delay and the options of BullMQ it was sent with, but for the retries', async () => {
        await createAdapter().send(
          'emails',
          { name: 'welcome', data: null },
          { delay: 5000, native: { priority: 2, jobId: 'custom', attempts: 5, delay: 1 } },
        );

        expect(queues[0].add).toHaveBeenCalledWith('welcome', null, {
          priority: 2,
          jobId: 'custom',
          // The queue module's: BullMQ must not retry by itself, nor wait another time
          attempts: 1,
          delay: 5000,
        });
      });
    });

    describe('#consume', () => {
      const bullJob = (overrides: Record<string, unknown> = {}) => ({
        id: 'job-1',
        name: 'welcome',
        data: { to: 'jane' },
        attemptsStarted: 1,
        moveToDelayed: vi.fn(async () => {}),
        ...overrides,
      });
      const consume = async (
        settle: (delivery: Delivery) => unknown,
        config: Record<string, unknown> = {},
      ) => {
        const adapter = createAdapter(config);
        const deliveries: Delivery[] = [];
        await adapter.consume('emails', { concurrency: 3 }, async (delivery) => {
          deliveries.push(delivery);
          await settle(delivery);
        });
        return { adapter, deliveries, worker: workers[0] };
      };

      it('should create a worker of BullMQ with the concurrency it is given', async () => {
        const { adapter, worker } = await consume(() => {});

        expect(workers).toHaveLength(1);
        expect(worker.name).toEqual('emails');
        expect(worker.options).toEqual({ connection, concurrency: 3 });
        expect(adapter.getWorker('emails')).toBe(worker);
        expect(adapter.getWorker('reports')).toBeUndefined();
      });

      it('should give it the prefix and the worker options of the configuration', async () => {
        const { worker } = await consume(() => {}, {
          prefix: 'app',
          workerOptions: { limiter: { max: 10, duration: 1000 }, concurrency: 50 },
        });

        expect(worker.options).toEqual({
          connection,
          prefix: 'app',
          limiter: { max: 10, duration: 1000 },
          // The one of the queue, which the queue module decides
          concurrency: 3,
        });
      });

      it('should create it with the options a listener of PRE_CREATE set', async () => {
        const events: BullMQWorkerPreCreateEvent[] = [];
        eventManager.on(BullMQWorkerPreCreateEvent, (event) => {
          events.push(event);
          event.setOptions({ ...event.getOptions(), lockDuration: 60000 });
        });
        const { worker } = await consume(() => {});

        expect(events[0].getQueue()).toEqual('emails');
        expect(worker.options).toEqual({ connection, concurrency: 3, lockDuration: 60000 });
      });

      it('should log the errors of the worker', async () => {
        const { worker } = await consume(() => {});
        const error = new Error('connection lost');
        const [event, listener] = worker.on.mock.calls[0];
        listener(error);

        expect(event).toEqual('error');
        expect(log.error).toHaveBeenCalledWith('BullMQ worker error', { queue: 'emails', error });
      });

      it('should deliver a job of BullMQ with its id, its name, its data, its attempt and itself', async () => {
        const { deliveries, worker } = await consume((delivery) => delivery.ack());
        const job = bullJob({ attemptsStarted: 2 });

        await expect(worker.processor(job, 'token')).resolves.toBeUndefined();
        expect(deliveries[0].job).toEqual({
          id: 'job-1',
          name: 'welcome',
          data: { to: 'jane' },
          attempt: 2,
        });
        expect(deliveries[0].native).toBe(job);
        expect(job.moveToDelayed).not.toHaveBeenCalled();
      });

      it('should move a job to retry to the delayed jobs of BullMQ, and tell BullMQ it did', async () => {
        const { worker } = await consume((delivery) => delivery.retry(5000));
        const job = bullJob();

        await expect(worker.processor(job, 'token')).rejects.toBeInstanceOf(DelayedError);
        expect(job.moveToDelayed).toHaveBeenCalledWith(6000, 'token');
      });

      it('should fail a rejected job for good in BullMQ, with the message and the stack of its error', async () => {
        const error = new Error('Invalid address');
        const { worker } = await consume((delivery) => delivery.reject(error));
        const failure = await worker.processor(bullJob(), 'token').catch((thrown: Error) => thrown);

        expect(failure).toBeInstanceOf(UnrecoverableError);
        expect(failure.message).toEqual('Invalid address');
        expect(failure.stack).toBe(error.stack);
      });
    });

    describe('#close', () => {
      it('should close the workers, then the queues', async () => {
        const adapter = createAdapter();
        const order: string[] = [];
        await adapter.send('emails', { name: 'welcome', data: null }, sendOptions);
        await adapter.consume('emails', { concurrency: 1 }, async () => {});
        await adapter.consume('reports', { concurrency: 1 }, async () => {});
        workers.forEach((worker) =>
          worker.close.mockImplementation(async () => {
            await new Promise((resolve) => {
              setTimeout(resolve, 10);
            });
            order.push(`worker ${worker.name}`);
          }),
        );
        queues[0].close.mockImplementation(async () => void order.push('queue emails'));

        const closing = adapter.close();
        await vi.runAllTimersAsync();
        await closing;

        expect(order).toEqual(['worker emails', 'worker reports', 'queue emails']);
      });

      it('should do nothing when it was not used', async () => {
        await expect(createAdapter().close()).resolves.toBeUndefined();
      });
    });
  });
});
