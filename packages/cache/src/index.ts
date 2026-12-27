import { allInstancesOf, defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager } from '@alliage/lifecycle';
import { logger } from '@alliage/logger';

import { Cache } from './cache.js';
import { config } from './config.js';
import { AbstractCacheStore, MemoryCacheStore } from './store/index.js';

export default class CacheModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('cache_memory_store', MemoryCacheStore, [
      parameter(config, (cacheConfig) => cacheConfig.memory.maxEntries),
    ]),
    defineService('cache', Cache, [
      parameter(config),
      allInstancesOf(AbstractCacheStore),
      instanceOf(EventManager),
      logger('cache'),
    ]),
  ];
}

export * from './cache.js';
export * from './config.js';
export * from './errors.js';
export * from './events.js';
export * from './store/index.js';
