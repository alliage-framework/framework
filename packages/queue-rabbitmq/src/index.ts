import { defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager } from '@alliage/lifecycle';
import { logger } from '@alliage/logger';

import { RabbitMQQueueAdapter } from './adapter.js';
import { config } from './config.js';

export default class QueueRabbitMQModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('queue_rabbitmq_adapter', RabbitMQQueueAdapter, [
      parameter(config),
      instanceOf(EventManager),
      logger('queue-rabbitmq'),
    ]),
  ];
}

export * from './adapter.js';
export * from './config.js';
export * from './events.js';
