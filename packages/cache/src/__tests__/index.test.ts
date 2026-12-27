import { ServiceContainer, allInstancesOf, derived, instanceOf } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import { describe, it, expect } from 'vitest';

import { Cache } from '../cache';
import { config } from '../config';
import { AbstractCacheStore, MemoryCacheStore } from '../store';
import CacheModule from '..';

describe('cache', () => {
  describe('CacheModule', () => {
    const module = new CacheModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });

      it('should provide the memory store and the cache, under their names', () => {
        expect(
          module.provides.flatMap((provided) =>
            provided.kind === 'service' ? [[provided.name, provided.ctor]] : [],
          ),
        ).toEqual([
          ['cache_memory_store', MemoryCacheStore],
          ['cache', Cache],
        ]);
      });
    });

    describe('services', () => {
      const createContainer = (store = 'memory') => {
        const serviceContainer = new ServiceContainer();
        serviceContainer.addService('event_manager', new EventManager());
        serviceContainer.addService('logger_factory', new LoggerFactory());
        serviceContainer.setParameter('cache', { store, ttl: 1000, memory: { maxEntries: 1 } });
        module.provides.forEach(
          (provided) => provided.kind === 'service' && serviceContainer.register(provided),
        );
        return serviceContainer;
      };

      it('should build a cache that uses the store of the configuration', async () => {
        const serviceContainer = createContainer();
        const cache = serviceContainer.getDependency(instanceOf(Cache));
        const [store] = serviceContainer.getDependency(allInstancesOf(AbstractCacheStore));

        await cache.set('a', 1);
        await cache.set('b', 2);

        expect(store).toBeInstanceOf(MemoryCacheStore);
        // The memory store was given the maximum of the configuration
        expect(await cache.get('a')).toBeUndefined();
        expect(await cache.get('b')).toBe(2);
      });

      it('should use a store the application registered', async () => {
        class OtherStore extends MemoryCacheStore {
          getName = () => 'other';
        }
        const serviceContainer = createContainer('other');
        serviceContainer.registerService('other_store', OtherStore, [
          derived(instanceOf(EventManager), () => 10),
        ]);
        const cache = serviceContainer.getDependency(instanceOf(Cache));
        await cache.set('key', 'value');

        expect(serviceContainer.getService<OtherStore>('other_store' as any).get('key')).toEqual(
          'value',
        );
      });
    });
  });
});
