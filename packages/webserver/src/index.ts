import { allInstancesOf, defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager } from '@alliage/lifecycle';
import { CONFIG_EVENTS, loadConfig } from '@alliage/config-loader';

import { AbstractAdapter } from './adapter/index.js';
import { AbstractController } from './controller/index.js';
import { AbstractMiddleware } from './middleware/index.js';
import { WebProcess } from './process/index.js';
import { config } from './config.js';

export default class WebserverModule extends AbstractLifeCycleAwareModule {
  provides = [
    defineService('web-process', WebProcess, [
      parameter(config),
      instanceOf(AbstractAdapter),
      allInstancesOf(AbstractMiddleware),
      allInstancesOf(AbstractController),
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
export * from './process/index.js';
export * from './middleware/index.js';
export * from './controller/index.js';
export * from './adapter/index.js';
export * from './network/index.js';
