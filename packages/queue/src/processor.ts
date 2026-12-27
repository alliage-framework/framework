import { JobSchema } from './definition.js';
import { Job } from './job.js';

/**
 * A method of a processor, and the jobs it is given
 */
export interface JobHandler {
  queue: string;
  /**
   * `undefined` for the jobs of the queue that no other handler names
   */
  name: string | undefined;
  /**
   * What the data of the job is validated against, if anything describes it
   */
  schema: JobSchema | undefined;
  handle: (job: Job) => unknown;
}

/**
 * Processes jobs. A processor is a service extending this class, whose methods decorated
 * with `@Process` are each given the jobs of one kind.
 */
export abstract class AbstractJobProcessor {
  private handlers?: JobHandler[];

  public addHandler(handler: JobHandler) {
    if (!this.handlers) {
      this.handlers = [];
    }
    this.handlers.push(handler);
  }

  public getHandlers() {
    return this.handlers ?? [];
  }
}
