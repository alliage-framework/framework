/* eslint-disable @typescript-eslint/no-explicit-any */
import { Job } from './job.js';

/**
 * Processes the jobs of a queue. A processor is a service extending this class.
 */
export abstract class AbstractJobProcessor<Data = any, Result = unknown> {
  /**
   * Name of the queue whose jobs it processes, as declared in the configuration
   */
  abstract getQueueName(): string;

  /**
   * The names of the jobs it processes: every job of the queue that no other processor
   * names, without it
   */
  getJobNames = (): string[] | undefined => undefined;

  /**
   * Does the job. An error makes it fail: it is retried or rejected according to the
   * configuration of the queue
   */
  abstract process(job: Job<Data>): Promise<Result> | Result;
}
