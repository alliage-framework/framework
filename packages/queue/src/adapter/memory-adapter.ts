import {
  AbstractQueueAdapter,
  AdapterSendOptions,
  ConsumeOptions,
  DeliveryHandler,
  JobPayload,
} from './abstract-adapter.js';

export const MEMORY_ADAPTER_NAME = 'memory';

/**
 * A job as the memory adapter keeps it: what `native` is for its deliveries
 */
export interface MemoryJob {
  id: string;
  /**
   * The job in JSON, as it would travel to a broker
   */
  payload: string;
  attempt: number;
}

export interface RejectedMemoryJob extends MemoryJob {
  queue: string;
  error: Error;
}

interface QueueState {
  waiting: MemoryJob[];
  active: number;
  consumer?: ConsumeOptions & { handle: DeliveryHandler };
}

/**
 * Keeps the jobs in the memory of the process: nothing to install, and nothing shared. A job
 * is only delivered to a worker of the process that sent it, and is lost when it stops.
 */
export class MemoryQueueAdapter extends AbstractQueueAdapter {
  private queues = new Map<string, QueueState>();

  private timers = new Set<NodeJS.Timeout>();

  private inProgress = new Set<Promise<void>>();

  private rejected: RejectedMemoryJob[] = [];

  private nextId = 1;

  private closed = false;

  getName() {
    return MEMORY_ADAPTER_NAME;
  }

  send(queue: string, job: JobPayload, { delay }: AdapterSendOptions) {
    const id = String(this.nextId);
    this.nextId += 1;
    // Serialized at once, as for a broker: what the sender does to the data afterwards is
    // not sent, and what cannot be sent fails here
    this.schedule(queue, { id, payload: JSON.stringify(job), attempt: 1 }, delay);
    return id;
  }

  consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
    this.getState(queue).consumer = { ...options, handle };
    this.deliver(queue);
  }

  /**
   * The jobs that were rejected, the oldest first: where this adapter keeps what failed
   */
  getRejectedJobs(): readonly RejectedMemoryJob[] {
    return this.rejected;
  }

  async close() {
    this.closed = true;
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    await Promise.all(this.inProgress);
  }

  private getState(queue: string) {
    const state = this.queues.get(queue) ?? { waiting: [], active: 0 };
    this.queues.set(queue, state);
    return state;
  }

  private schedule(queue: string, job: MemoryJob, delay: number) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      this.getState(queue).waiting.push(job);
      this.deliver(queue);
    }, delay);
    this.timers.add(timer);
  }

  private deliver(queue: string) {
    const state = this.getState(queue);
    const { consumer } = state;
    while (
      consumer &&
      !this.closed &&
      state.active < consumer.concurrency &&
      state.waiting.length > 0
    ) {
      const job = state.waiting.shift() as MemoryJob;
      state.active += 1;
      const done: Promise<void> = consumer
        .handle({
          job: { ...(JSON.parse(job.payload) as JobPayload), id: job.id, attempt: job.attempt },
          native: job,
          ack: () => {},
          retry: (delay) => this.schedule(queue, { ...job, attempt: job.attempt + 1 }, delay),
          reject: (error) => void this.rejected.push({ ...job, queue, error }),
        })
        .finally(() => {
          state.active -= 1;
          this.inProgress.delete(done);
          this.deliver(queue);
        });
      this.inProgress.add(done);
    }
  }
}
