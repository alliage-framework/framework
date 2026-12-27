import { describe, it, expect } from 'vitest';

import {
  DuplicateJobProcessorError,
  InvalidJobDataError,
  JobQueueMismatchError,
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
      'A and B both process the "welcome" jobs of the queue "emails". A job goes to one method: please keep one of the two "@Process"',
    );
    expect(new DuplicateJobProcessorError('emails', undefined, ['A', 'B']).message).toEqual(
      'A and B both process the jobs without a method of their own of the queue "emails". A job goes to one method: please keep one of the two "@Process"',
    );
    expect(new JobQueueMismatchError('welcome', 'emails', 'reports').message).toEqual(
      'The "welcome" jobs go through the queue "emails": they cannot be sent to the queue "reports"',
    );
    expect(new MissingJobProcessorError('emails').message).toEqual(
      'No job processor for the queue "emails": there is nothing to work on',
    );
    expect(new UnknownJobError('emails', 'welcome').message).toEqual(
      'No job processor for the "welcome" jobs of the queue "emails"',
    );
    expect(new UnrecoverableJobError('invalid address')).toBeInstanceOf(Error);

    // Not worth another attempt, and it says where the data is wrong without showing it
    const invalid = new InvalidJobDataError('emails', 'welcome', [
      { path: 'to', message: 'Expected a string' },
      { path: '', message: 'Unknown key' },
    ]);
    expect(invalid).toBeInstanceOf(UnrecoverableJobError);
    expect(invalid.issues).toHaveLength(2);
    expect(invalid.message).toEqual(
      'Invalid data for the "welcome" job of the queue "emails": to: Expected a string; Unknown key',
    );
  });
});
