import { defineEvent } from '@alliage/lifecycle';
import type { ConsumerConfig, StreamConfig } from '@nats-io/jetstream';

export interface NatsStreamPreCreateEventPayload {
  /**
   * What the stream of the jobs is about to be created with
   */
  config: Partial<StreamConfig> & { name: string };
}

export class NatsStreamPreCreateEvent extends defineEvent<NatsStreamPreCreateEventPayload>()(
  '@queue-nats/STREAM_EVENTS/PRE_CREATE',
  { writable: ['config'] },
) {}

export interface NatsConsumerPreCreateEventPayload {
  /**
   * Name of the queue of the application
   */
  queue: string;
  /**
   * What the consumer of the queue is about to be created with
   */
  config: Partial<ConsumerConfig>;
}

export class NatsConsumerPreCreateEvent extends defineEvent<NatsConsumerPreCreateEventPayload>()(
  '@queue-nats/CONSUMER_EVENTS/PRE_CREATE',
  { writable: ['config'] },
) {}
