import { defineService, instanceOf, parameter } from '@alliage/di';
import { EventManager, AbstractLifeCycleAwareModule } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';

import { ExpressAdapter } from './adapter/index.js';
import { config } from './config.js';

export default class WebserverExpressModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('webserver-express-adapter', ExpressAdapter, [
      parameter(config),
      instanceOf(EventManager),
      instanceOf(LoggerFactory),
      parameter('environment'),
    ]),
  ];
}

export * from './config.js';
export * from './adapter/index.js';
export * from './middleware/index.js';
export * from './network/index.js';
