import { EventManager } from '@alliage/lifecycle';
import { Logger } from '@alliage/logger';
import {
  AbstractQueueAdapter,
  AdapterSendOptions,
  ConsumeOptions,
  DeliveryHandler,
  JobPayload,
} from '@alliage/queue';
import {
  DelayedError,
  Job as BullMQJob,
  JobsOptions,
  Queue as BullMQQueue,
  QueueOptions,
  UnrecoverableError,
  Worker as BullMQWorker,
  WorkerOptions,
} from 'bullmq';

import { Config } from './config.js';
import { BullMQQueuePreCreateEvent, BullMQWorkerPreCreateEvent } from './events.js';

export const BULLMQ_ADAPTER_NAME = 'bullmq';

/**
 * What a job can be sent with as `native` options: the job options of BullMQ, but for what
 * the queue module decides itself
 */
export type BullMQSendOptions = Omit<JobsOptions, 'delay' | 'attempts' | 'backoff'>;

/**
 * Carries the jobs through BullMQ. A delivery has the job of BullMQ as `native`.
 */
export class BullMQQueueAdapter extends AbstractQueueAdapter {
  private queues = new Map<string, Promise<BullMQQueue>>();

  private workers = new Map<string, BullMQWorker>();

  constructor(
    private config: Config,
    private eventManager: EventManager,
    private log: Logger,
  ) {
    super();
  }

  getName() {
    return BULLMQ_ADAPTER_NAME;
  }

  /**
   * The queue of BullMQ behind a queue, for what only BullMQ offers: job schedulers,
   * counts, pausing, cleaning...
   */
  getQueue(name: string) {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = (async () => {
        const preCreateEvent = await this.eventManager.emit(
          new BullMQQueuePreCreateEvent({
            queue: name,
            options: this.withConnection<QueueOptions>({
              defaultJobOptions: this.config.defaultJobOptions,
            }),
          }),
        );
        return new BullMQQueue(name, preCreateEvent.getOptions());
      })();
      this.queues.set(name, queue);
    }
    return queue;
  }

  /**
   * The worker of BullMQ that consumes a queue in this process, if any
   */
  getWorker(queue: string) {
    return this.workers.get(queue);
  }

  async send(name: string, job: JobPayload, { delay, native }: AdapterSendOptions) {
    const queue = await this.getQueue(name);
    const added = await queue.add(job.name, job.data, {
      ...(native as BullMQSendOptions),
      delay,
      // The queue module decides whether a job is retried: BullMQ must not do it as well
      attempts: 1,
    });
    return added.id as string;
  }

  async consume(queue: string, { concurrency }: ConsumeOptions, handle: DeliveryHandler) {
    const preCreateEvent = await this.eventManager.emit(
      new BullMQWorkerPreCreateEvent({
        queue,
        options: this.withConnection<WorkerOptions>({ ...this.config.workerOptions, concurrency }),
      }),
    );
    const worker = new BullMQWorker(
      queue,
      async (job: BullMQJob, token?: string) => {
        // What BullMQ must be told by throwing, once the handler has returned
        let failure: Error | undefined;
        await handle({
          job: {
            id: job.id as string,
            name: job.name,
            data: job.data,
            attempt: job.attemptsStarted,
          },
          native: job,
          ack: () => {},
          retry: async (delay) => {
            // The same job, with its id and its history, waits again
            await job.moveToDelayed(Date.now() + delay, token);
            failure = new DelayedError();
          },
          reject: (error) => {
            // Kept in the failed set of BullMQ, whatever attempts the job was added with
            failure = Object.assign(new UnrecoverableError(error.message), { stack: error.stack });
          },
        });
        if (failure) {
          throw failure;
        }
      },
      preCreateEvent.getOptions(),
    );
    // Without a listener, an error of the connection would be an uncaught one
    worker.on('error', (error) => this.log.error('BullMQ worker error', { queue, error }));
    this.workers.set(queue, worker);
  }

  async close() {
    // The workers first: they wait for their jobs in progress, which may still send others
    await Promise.all([...this.workers.values()].map((worker) => worker.close()));
    await Promise.all([...this.queues.values()].map(async (queue) => (await queue).close()));
  }

  private withConnection<Options>(options: object) {
    return {
      ...options,
      connection: this.config.connection,
      ...(this.config.prefix === undefined ? {} : { prefix: this.config.prefix }),
    } as Options;
  }
}
