import { describe, it, expect } from 'vitest';

import {
  DuplicateJobProcessorError,
  MissingJobProcessorError,
  UnknownJobError,
  UnknownQueueAdapterError,
  UnknownQueueError,
  UnrecoverableJobError,
} from '../errors';

describe('queue/errors', () => {
  it('should say what is wrong and what to do about it', () => {
    expect(new UnknownQueueAdapterError('redis', ['memory', 'bullmq']).message).toEqual(
      'Unknown queue adapter "redis". Available adapters: memory, bullmq. Please check the "adapter" option of "config/queue.yaml", and that the module of the adapter is installed',
    );
    expect(new UnknownQueueError('emials', ['emails', 'reports']).message).toEqual(
      'Unknown queue "emials". Queues of "config/queue.yaml": emails, reports. A queue must be declared there before it is used',
    );
    expect(new DuplicateJobProcessorError('emails', 'welcome', ['A', 'B']).message).toEqual(
      'A and B both process the "welcome" jobs of the queue "emails". Please give each of them its own job names with "getJobNames"',
    );
    expect(new DuplicateJobProcessorError('emails', undefined, ['A', 'B']).message).toEqual(
      'A and B both process every job of the queue "emails". Please give each of them its own job names with "getJobNames"',
    );
    expect(new MissingJobProcessorError('emails').message).toEqual(
      'No job processor for the queue "emails": there is nothing to work on',
    );
    expect(new UnknownJobError('emails', 'welcome').message).toEqual(
      'No job processor for the "welcome" jobs of the queue "emails"',
    );
    expect(new UnrecoverableJobError('invalid address')).toBeInstanceOf(Error);
  });
});
