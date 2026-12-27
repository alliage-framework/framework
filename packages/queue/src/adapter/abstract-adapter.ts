/**
 * What goes through a broker for a job
 */
export interface JobPayload {
  name: string;
  /**
   * Anything JSON can hold
   */
  data: unknown;
}

export interface AdapterSendOptions {
  /**
   * In milliseconds; 0 for a job that can be delivered at once
   */
  delay: number;
  /**
   * What the application gave for the broker, if anything
   */
  native: unknown;
}

export interface ConsumeOptions {
  /**
   * The most deliveries of the queue that may be in progress at the same time
   */
  concurrency: number;
}

/**
 * A job given to a worker, and the three things that can be answered about it. Exactly one
 * of them is called, once, before the handler it was given to returns
 */
export interface Delivery<Native = unknown> {
  job: JobPayload & {
    /**
     * The same at each attempt
     */
    id: string;
    /**
     * 1 for the first delivery of the job, one more after each `retry`
     */
    attempt: number;
  };
  /**
   * What the broker gave for this delivery
   */
  native: Native;
  /**
   * The job is done: it must never be delivered again
   */
  ack(): Promise<void> | void;
  /**
   * The job failed and gets another attempt: it must be delivered again, not before `delay`
   * milliseconds, with the same id and the next attempt number
   */
  retry(delay: number): Promise<void> | void;
  /**
   * The job failed for good: it must never be delivered again, and is kept wherever the
   * broker keeps what failed, if it does
   */
  reject(error: Error): Promise<void> | void;
}

/**
 * Never rejects
 */
export type DeliveryHandler = (delivery: Delivery) => Promise<void>;

/**
 * Carries the jobs to and from a broker. An adapter is a service extending this class; the
 * one named by the `adapter` option of the configuration is used.
 *
 * It decides nothing: which processor gets a job, whether a failed job is retried and when,
 * the events and the logs belong to the queue module, the same with every broker. An adapter
 * must not connect to anything before one of its methods is called.
 */
export abstract class AbstractQueueAdapter {
  /**
   * The name the configuration selects the adapter with
   */
  abstract getName(): string;

  /**
   * Sends a job to a queue, to be delivered once to whoever consumes it, in this process or
   * another one
   * @returns The id of the job
   */
  abstract send(
    queue: string,
    job: JobPayload,
    options: AdapterSendOptions,
  ): Promise<string> | string;

  /**
   * Starts giving the jobs of a queue to the handler, those that were sent before included.
   * Called once per queue at most
   */
  abstract consume(
    queue: string,
    options: ConsumeOptions,
    handle: DeliveryHandler,
  ): Promise<void> | void;

  /**
   * Stops delivering, waits for the handlers in progress, then releases what it holds. Does
   * nothing when nothing was ever sent nor consumed
   */
  abstract close(): Promise<void> | void;
}
