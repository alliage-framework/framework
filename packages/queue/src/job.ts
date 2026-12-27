/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * A job as a processor receives it
 */
export interface Job<Data = any, Native = unknown> {
  /**
   * Given by the broker; the same at each attempt
   */
  id: string;
  /**
   * What kind of job it is: what its processor is chosen from
   */
  name: string;
  /**
   * What was sent, as JSON gives it back: a Date comes back as a string
   */
  data: Data;
  /**
   * 1 the first time the job is processed
   */
  attempt: number;
  /**
   * Name of the queue it comes from
   */
  queue: string;
  /**
   * What the adapter got from the broker for this job, for what only that broker offers
   */
  native: Native;
}

export interface SendOptions<Native = unknown> {
  /**
   * How long the job waits before it can be processed, in milliseconds
   */
  delay?: number;
  /**
   * Options of the broker, given to the adapter as they are: see the adapter for what it takes
   */
  native?: Native;
}
