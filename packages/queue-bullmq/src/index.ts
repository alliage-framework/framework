import { defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager } from '@alliage/lifecycle';
import { logger } from '@alliage/logger';

import { BullMQQueueAdapter } from './adapter.js';
import { config } from './config.js';

export default class QueueBullMQModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('queue_bullmq_adapter', BullMQQueueAdapter, [
      parameter(config),
      instanceOf(EventManager),
      logger('queue-bullmq'),
    ]),
  ];
}

export * from './adapter.js';
export * from './config.js';
export * from './events.js';
