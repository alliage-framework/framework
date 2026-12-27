import { defineEvent } from '@alliage/lifecycle';
import type { QueueOptions, WorkerOptions } from 'bullmq';

export interface BullMQQueuePreCreateEventPayload {
  /**
   * Name of the queue
   */
  queue: string;
  /**
   * What the queue of BullMQ is about to be created with
   */
  options: QueueOptions;
}

export class BullMQQueuePreCreateEvent extends defineEvent<BullMQQueuePreCreateEventPayload>()(
  '@queue-bullmq/QUEUE_EVENTS/PRE_CREATE',
  { writable: ['options'] },
) {}

export interface BullMQWorkerPreCreateEventPayload {
  queue: string;
  /**
   * What the worker of BullMQ is about to be created with
   */
  options: WorkerOptions;
}

export class BullMQWorkerPreCreateEvent extends defineEvent<BullMQWorkerPreCreateEventPayload>()(
  '@queue-bullmq/WORKER_EVENTS/PRE_CREATE',
  { writable: ['options'] },
) {}
