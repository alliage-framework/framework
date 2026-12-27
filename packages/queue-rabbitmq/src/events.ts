import { defineEvent } from '@alliage/lifecycle';
import type { Options } from 'amqplib';

export interface RabbitMQQueuePreAssertEventPayload {
  /**
   * Name of the queue of the application
   */
  queue: string;
  /**
   * What the queue of RabbitMQ is about to be declared with
   */
  options: Options.AssertQueue;
}

export class RabbitMQQueuePreAssertEvent extends defineEvent<RabbitMQQueuePreAssertEventPayload>()(
  '@queue-rabbitmq/QUEUE_EVENTS/PRE_ASSERT',
  { writable: ['options'] },
) {}
