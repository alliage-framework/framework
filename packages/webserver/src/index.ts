import { allInstancesOf, defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager } from '@alliage/lifecycle';
import { LoggerFactory, logger } from '@alliage/logger';

import { AbstractAdapter } from './adapter/index.js';
import { AbstractController } from './controller/index.js';
import { AbstractMiddleware } from './middleware/index.js';
import { WebProcess } from './process/index.js';
import { config } from './config.js';

export default class WebserverModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('web-process', WebProcess, [
      parameter(config),
      instanceOf(AbstractAdapter),
      allInstancesOf(AbstractMiddleware),
      allInstancesOf(AbstractController),
      instanceOf(EventManager),
      logger('webserver'),
      // For what is logged about each request
      instanceOf(LoggerFactory),
    ]),
  ];

}

export * from './config.js';
export * from './process/index.js';
export * from './middleware/index.js';
export * from './controller/index.js';
export * from './adapter/index.js';
export * from './network/index.js';
