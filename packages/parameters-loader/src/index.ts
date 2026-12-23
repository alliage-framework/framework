import { AbstractLifeCycleAwareModule } from '@alliage/lifecycle';
import { CONFIG_EVENTS, loadConfig } from '@alliage/config-loader';

import { config } from './config.js';

export default class ParametersLoaderModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return {
      [CONFIG_EVENTS.LOAD]: loadConfig(config),
    };
  }
}

export * from './config.js';
