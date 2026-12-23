import { CONFIG_EVENTS, loadConfig } from '@alliage/config-loader';
import { defineService, instanceOf, parameter } from '@alliage/di';
import { EventManager, AbstractLifeCycleAwareModule } from '@alliage/lifecycle';

import { ExpressAdapter } from './adapter/index.js';
import { config } from './config.js';

export default class WebserverExpressModule extends AbstractLifeCycleAwareModule {
  provides = [
    defineService('webserver-express-adapter', ExpressAdapter, [
      parameter(config),
      instanceOf(EventManager),
    ]),
  ];

  getEventHandlers() {
    return {
      [CONFIG_EVENTS.LOAD]: loadConfig(config),
    };
  }
}

export * from './config.js';
export * from './adapter/index.js';
export * from './middleware/index.js';
export * from './network/index.js';
