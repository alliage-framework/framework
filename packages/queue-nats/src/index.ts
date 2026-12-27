import { defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager } from '@alliage/lifecycle';
import { logger } from '@alliage/logger';

import { NatsQueueAdapter } from './adapter.js';
import { config } from './config.js';

export default class QueueNatsModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('queue_nats_adapter', NatsQueueAdapter, [
      parameter(config),
      instanceOf(EventManager),
      logger('queue-nats'),
    ]),
  ];
}

export * from './adapter.js';
export * from './config.js';
export * from './events.js';
