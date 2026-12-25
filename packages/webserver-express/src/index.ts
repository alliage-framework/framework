import { defineService, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule } from '@alliage/lifecycle';

import { ExpressAdapter } from './adapter/index.js';
import { config } from './config.js';

export default class WebserverExpressModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('webserver-express-adapter', ExpressAdapter, [
      parameter(config),
      parameter('environment'),
    ]),
  ];
}

export * from './config.js';
export * from './adapter/index.js';
export * from './middleware/index.js';
export * from './network/index.js';
