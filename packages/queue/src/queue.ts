import { EventManager } from '@alliage/lifecycle';
import { Logger } from '@alliage/logger';

import { AbstractQueueAdapter } from './adapter/index.js';
import { Config } from './config.js';
import { UnknownQueueAdapterError, UnknownQueueError } from './errors.js';
import { QueuePostSendEvent, QueuePreSendEvent } from './events.js';
import { SendOptions } from './job.js';

/**
 * A queue of the configuration: what jobs are sent with
 */
export class Queue {
  constructor(
    private name: string,
    private manager: QueueManager,
    private eventManager: EventManager,
  ) {}

  getName() {
    return this.name;
  }

  /**
   * Sends a job, to be processed once by a worker of the queue
   * @param name What kind of job it is: its processor is chosen from it
   * @param data Anything JSON can hold
   * @returns The id of the job
   */
  async send(name: string, data: unknown = null, options: SendOptions = {}) {
    const preSendEvent = await this.eventManager.emit(
      new QueuePreSendEvent({
        queue: this.name,
        name,
        data,
        delay: options.delay ?? 0,
        native: options.native,
      }),
    );
    const payload = { data: preSendEvent.getData(), delay: preSendEvent.getDelay() };
    if (!(payload.delay >= 0) || !Number.isFinite(payload.delay)) {
      throw new RangeError(`The delay of a job must be a positive number of milliseconds`);
    }

    const id = await this.manager
      .getAdapter()
      .send(
        this.name,
        { name, data: payload.data },
        { delay: payload.delay, native: preSendEvent.getNative() },
      );
    await this.eventManager.emit(new QueuePostSendEvent({ queue: this.name, id, name, ...payload }));
    return id;
  }
}

/**
 * Knows the queues of the configuration and the adapter they go through
 */
export class QueueManager {
  private adapter?: AbstractQueueAdapter;

  private queues = new Map<string, Queue>();

  private closing?: Promise<void>;

  constructor(
    private config: Config,
    private adapters: AbstractQueueAdapter[],
    private eventManager: EventManager,
    private log: Logger,
  ) {}

  /**
   * The adapter the configuration names. It is only looked for when something needs it: an
   * application that sends and processes nothing does not fail on it
   */
  getAdapter() {
    if (!this.adapter) {
      const { adapter: name } = this.config;
      this.adapter = this.adapters.find((candidate) => candidate.getName() === name);
      if (!this.adapter) {
        throw new UnknownQueueAdapterError(
          name,
          this.adapters.map((candidate) => candidate.getName()),
        );
      }
      this.log.debug('Queue adapter selected', { adapter: name });
    }
    return this.adapter;
  }

  /**
   * The names of the queues of the configuration
   */
  getQueueNames() {
    return Object.keys(this.config.queues);
  }

  /**
   * The settings of a queue of the configuration
   */
  getQueueConfig(name: string) {
    if (!Object.hasOwn(this.config.queues, name)) {
      throw new UnknownQueueError(name, this.getQueueNames());
    }
    return this.config.queues[name];
  }

  /**
   * A queue of the configuration
   */
  get(name: string) {
    let queue = this.queues.get(name);
    if (!queue) {
      // A queue nobody declared is a queue nobody works on: a typo must not create one
      this.getQueueConfig(name);
      queue = new Queue(name, this, this.eventManager);
      this.queues.set(name, queue);
    }
    return queue;
  }

  /**
   * Closes the adapter, if anything used it: the jobs in progress are finished first
   */
  close() {
    if (this.adapter && !this.closing) {
      const { adapter } = this;
      this.closing = (async () => {
        await adapter.close();
        this.log.debug('Queue adapter closed', { adapter: adapter.getName() });
      })();
    }
    return this.closing ?? Promise.resolve();
  }
}
