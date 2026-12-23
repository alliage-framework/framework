import { AbstractLifeCycleAwareModule } from '@alliage/lifecycle';

import { config } from './config.js';

export default class ParametersLoaderModule extends AbstractLifeCycleAwareModule {
  provides = [config];
}

export * from './config.js';
