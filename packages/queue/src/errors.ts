export class UnknownQueueAdapterError extends Error {
  constructor(name: string, available: string[]) {
    super(
      `Unknown queue adapter "${name}". Available adapters: ${available.join(', ')}. Please check the "adapter" option of "config/queue.yaml", and that the module of the adapter is installed`,
    );
  }
}

export class UnknownQueueError extends Error {
  constructor(name: string, available: string[]) {
    super(
      `Unknown queue "${name}". Queues of "config/queue.yaml": ${available.join(', ')}. A queue must be declared there before it is used`,
    );
  }
}

export class DuplicateJobProcessorError extends Error {
  constructor(queue: string, jobName: string | undefined, processors: string[]) {
    super(
      `${processors.join(' and ')} both process ${
        jobName === undefined ? 'the jobs without a method of their own' : `the "${jobName}" jobs`
      } of the queue "${queue}". A job goes to one method: please keep one of the two "@Process"`,
    );
  }
}

/**
 * A job that is sent to another queue than the one of its definition
 */
export class JobQueueMismatchError extends Error {
  constructor(jobName: string, jobQueue: string, queue: string) {
    super(
      `The "${jobName}" jobs go through the queue "${jobQueue}": they cannot be sent to the queue "${queue}"`,
    );
  }
}

export class MissingJobProcessorError extends Error {
  constructor(queue: string) {
    super(`No job processor for the queue "${queue}": there is nothing to work on`);
  }
}

/**
 * A job nothing processes: retrying it would not change that
 */
export class UnknownJobError extends Error {
  constructor(queue: string, jobName: string) {
    super(`No job processor for the "${jobName}" jobs of the queue "${queue}"`);
  }
}

/**
 * Thrown by a processor for a job that must not be retried, whatever the attempts it has left
 */
export class UnrecoverableJobError extends Error {}

/**
 * The data of a job does not match the schema of its definition. As a failure of a job, it
 * is not worth another attempt: the data would be the same
 */
export class InvalidJobDataError extends UnrecoverableJobError {
  constructor(
    queue: string,
    jobName: string,
    /**
     * What is wrong, and where: never the data itself
     */
    public issues: ReadonlyArray<{ path: string; message: string }>,
  ) {
    super(
      `Invalid data for the "${jobName}" job of the queue "${queue}": ${issues
        .map(({ path, message }) => (path === '' ? message : `${path}: ${message}`))
        .join('; ')}`,
    );
  }
}
