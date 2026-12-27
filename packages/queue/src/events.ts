import { defineEvent } from '@alliage/lifecycle';

import { Job } from './job.js';
import { AbstractJobProcessor } from './processor.js';

export interface QueuePreSendEventPayload {
  queue: string;
  name: string;
  data: unknown;
  /**
   * In milliseconds
   */
  delay: number;
  /**
   * The options of the broker, for the adapter
   */
  native: unknown;
}

export class QueuePreSendEvent extends defineEvent<QueuePreSendEventPayload>()(
  '@queue/QUEUE_EVENTS/PRE_SEND',
  { writable: ['data', 'delay', 'native'] },
) {}

export interface QueuePostSendEventPayload {
  queue: string;
  /**
   * The id the broker gave to the job
   */
  id: string;
  name: string;
  data: unknown;
  delay: number;
}

export class QueuePostSendEvent extends defineEvent<QueuePostSendEventPayload>()(
  '@queue/QUEUE_EVENTS/POST_SEND',
) {}

export interface QueueWorkerStartEventPayload {
  queue: string;
  /**
   * How many jobs of the queue are processed at the same time
   */
  concurrency: number;
}

export class QueueWorkerPreStartEvent extends defineEvent<QueueWorkerStartEventPayload>()(
  '@queue/WORKER_EVENTS/PRE_START',
  { writable: ['concurrency'] },
) {}

export class QueueWorkerPostStartEvent extends defineEvent<QueueWorkerStartEventPayload>()(
  '@queue/WORKER_EVENTS/POST_START',
) {}

export interface QueueJobPreProcessEventPayload {
  job: Job;
  processor: AbstractJobProcessor;
}

export class QueueJobPreProcessEvent extends defineEvent<QueueJobPreProcessEventPayload>()(
  '@queue/JOB_EVENTS/PRE_PROCESS',
) {}

export interface QueueJobPostProcessEventPayload {
  job: Job;
  processor: AbstractJobProcessor;
  /**
   * What the processor returned
   */
  result: unknown;
}

export class QueueJobPostProcessEvent extends defineEvent<QueueJobPostProcessEventPayload>()(
  '@queue/JOB_EVENTS/POST_PROCESS',
) {}

export interface QueueJobFailedEventPayload {
  job: Job;
  error: Error;
  /**
   * Whether the job gets another attempt
   */
  retry: boolean;
  /**
   * How long it waits for it, in milliseconds
   */
  delay: number;
}

export class QueueJobFailedEvent extends defineEvent<QueueJobFailedEventPayload>()(
  '@queue/JOB_EVENTS/FAILED',
  { writable: ['retry', 'delay'] },
) {}
