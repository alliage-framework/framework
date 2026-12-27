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
        jobName === undefined ? 'every job' : `the "${jobName}" jobs`
      } of the queue "${queue}". Please give each of them its own job names with "getJobNames"`,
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
