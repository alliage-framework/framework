import { EventManager } from '@alliage/lifecycle';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { Cache } from '../cache';
import { UnknownCacheStoreError } from '../errors';
import {
  CacheHitEvent,
  CacheMissEvent,
  CachePostClearEvent,
  CachePostDeleteEvent,
  CachePostSetEvent,
  CachePreSetEvent,
} from '../events';
import { AbstractCacheStore, MemoryCacheStore } from '../store';

describe('cache/cache', () => {
  describe('Cache', () => {
    // A store that answers later, as a remote one does
    class RemoteStore extends AbstractCacheStore {
      private entries = new Map<string, unknown>();

      getName = () => 'remote';

      get = vi.fn(async (key: string) => this.entries.get(key));

      set = vi.fn(async (key: string, value: unknown, _ttl?: number) => {
        this.entries.set(key, value);
      });

      delete = vi.fn(async (key: string) => {
        this.entries.delete(key);
      });

      clear = vi.fn(async () => {
        this.entries.clear();
      });
    }

    const log = { debug: vi.fn() };
    let eventManager: EventManager;
    let memoryStore: MemoryCacheStore;
    let remoteStore: RemoteStore;
    // The events emitted, in order
    let events: { getType(): string }[];

    const createCache = (config: { store?: string; ttl?: number } = {}) =>
      new Cache(
        { store: 'remote', memory: { maxEntries: 10 }, ...config },
        [memoryStore, remoteStore],
        eventManager,
        log as any,
      );
    const emitted = () => events.map((event) => event.getType().split('/').pop());

    beforeEach(() => {
      log.debug.mockClear();
      eventManager = new EventManager();
      memoryStore = new MemoryCacheStore(10);
      remoteStore = new RemoteStore();
      events = [];
      [
        CacheHitEvent,
        CacheMissEvent,
        CachePreSetEvent,
        CachePostSetEvent,
        CachePostDeleteEvent,
        CachePostClearEvent,
      ].forEach((event) => eventManager.on(event, (e: { getType(): string }) => void events.push(e)));
    });

    describe('#constructor', () => {
      it('should use the store the configuration names', async () => {
        await createCache({ store: 'memory' }).set('key', 'value');

        expect(memoryStore.get('key')).toEqual('value');
        expect(remoteStore.set).not.toHaveBeenCalled();
        expect(log.debug).toHaveBeenCalledWith('Cache store selected', { store: 'memory' });
      });

      it('should fail when no store has the name of the configuration', () => {
        expect(() => createCache({ store: 'redis' })).toThrow(UnknownCacheStoreError);
        expect(() => createCache({ store: 'redis' })).toThrow(
          'Unknown cache store "redis". Available stores: memory, remote. Please check the "store" option of "config/cache.yaml"',
        );
      });
    });

    describe('#get', () => {
      it('should return the value of the store and emit a HIT event', async () => {
        const cache = createCache();
        await remoteStore.set('key', { id: 1 });

        expect(await cache.get('key')).toEqual({ id: 1 });
        expect(emitted()).toEqual(['HIT']);
        expect((events[0] as CacheHitEvent).getKey()).toEqual('key');
        expect((events[0] as CacheHitEvent).getValue()).toEqual({ id: 1 });
      });

      it.each([null, 0, '', false])('should take %o for a value', async (value) => {
        const cache = createCache();
        await remoteStore.set('key', value);

        expect(await cache.get('key')).toBe(value);
        expect(emitted()).toEqual(['HIT']);
      });

      it('should return undefined and emit a MISS event when the store has nothing', async () => {
        const cache = createCache();

        expect(await cache.get('key')).toBeUndefined();
        expect(emitted()).toEqual(['MISS']);
        expect((events[0] as CacheMissEvent).getKey()).toEqual('key');
      });

      it('should return the value a listener of HIT set', async () => {
        const cache = createCache();
        await remoteStore.set('key', 'stored');
        eventManager.on(CacheHitEvent, (event) => void event.setValue(`${event.getValue()}!`));

        expect(await cache.get('key')).toEqual('stored!');
      });
    });

    describe('#set', () => {
      it('should give the value to the store between PRE_SET and POST_SET', async () => {
        const cache = createCache();
        await cache.set('key', 'value', { ttl: 1000 });

        expect(remoteStore.set).toHaveBeenCalledWith('key', 'value', 1000);
        expect(emitted()).toEqual(['PRE_SET', 'POST_SET']);
        expect((events[1] as CachePostSetEvent).getKey()).toEqual('key');
        expect((events[1] as CachePostSetEvent).getValue()).toEqual('value');
        expect((events[1] as CachePostSetEvent).getTtl()).toEqual(1000);
      });

      it('should use the TTL of the configuration by default', async () => {
        await createCache({ ttl: 60000 }).set('key', 'value');
        await createCache({ ttl: 60000 }).set('forever', 'value', { ttl: Infinity });

        expect(remoteStore.set).toHaveBeenCalledWith('key', 'value', 60000);
        expect(remoteStore.set).toHaveBeenCalledWith('forever', 'value', Infinity);
      });

      it('should not make the entry expire without any TTL', async () => {
        await createCache().set('key', 'value');

        expect(remoteStore.set).toHaveBeenCalledWith('key', 'value', undefined);
      });

      it('should store the value and the TTL a listener of PRE_SET set', async () => {
        const cache = createCache();
        eventManager.on(CachePreSetEvent, (event) => {
          event.setValue({ wrapped: event.getValue() }).setTtl(5);
        });
        await cache.set('key', 'value', { ttl: 1000 });

        expect(remoteStore.set).toHaveBeenCalledWith('key', { wrapped: 'value' }, 5);
        expect((events[1] as CachePostSetEvent).getValue()).toEqual({ wrapped: 'value' });
        expect((events[1] as CachePostSetEvent).getTtl()).toEqual(5);
      });

      it('should refuse to cache undefined', async () => {
        const cache = createCache();

        await expect(cache.set('key', undefined)).rejects.toThrow(
          new TypeError('"undefined" cannot be cached (key "key"): use "null" instead'),
        );
        expect(remoteStore.set).not.toHaveBeenCalled();
        expect(emitted()).toEqual(['PRE_SET']);
      });

      it.each([0, -1, NaN])('should refuse a TTL of %d', async (ttl) => {
        const cache = createCache();

        await expect(cache.set('key', 'value', { ttl })).rejects.toThrow(
          new RangeError('The TTL of a cache entry must be a positive number (key "key")'),
        );
        expect(remoteStore.set).not.toHaveBeenCalled();
      });
    });

    describe('#delete', () => {
      it('should delete the entry of the store, then emit a POST_DELETE event', async () => {
        const cache = createCache();
        await remoteStore.set('key', 'value');
        await cache.delete('key');

        expect(await remoteStore.get('key')).toBeUndefined();
        expect(emitted()).toEqual(['POST_DELETE']);
        expect((events[0] as CachePostDeleteEvent).getKey()).toEqual('key');
      });
    });

    describe('#clear', () => {
      it('should empty the store, then emit a POST_CLEAR event', async () => {
        const cache = createCache();
        await remoteStore.set('key', 'value');
        await cache.clear();

        expect(await remoteStore.get('key')).toBeUndefined();
        expect(emitted()).toEqual(['POST_CLEAR']);
        expect((events[0] as CachePostClearEvent).getStore()).toEqual('remote');
      });
    });

    describe('#getOrSet', () => {
      it('should return what is cached without calling the factory', async () => {
        const cache = createCache();
        const factory = vi.fn();
        await remoteStore.set('key', 'cached');

        expect(await cache.getOrSet('key', factory)).toEqual('cached');
        expect(factory).not.toHaveBeenCalled();
        expect(emitted()).toEqual(['HIT']);
      });

      it('should cache and return what the factory returns when nothing is cached', async () => {
        const cache = createCache();
        const factory = vi.fn(async () => 'computed');

        expect(await cache.getOrSet('key', factory, { ttl: 1000 })).toEqual('computed');
        expect(remoteStore.set).toHaveBeenCalledWith('key', 'computed', 1000);
        expect(emitted()).toEqual(['MISS', 'PRE_SET', 'POST_SET']);

        expect(await cache.getOrSet('key', factory)).toEqual('computed');
        expect(factory).toHaveBeenCalledTimes(1);
      });

      it('should run the factory once for those that ask for the same key meanwhile', async () => {
        const cache = createCache();
        let finish!: (value: string) => void;
        const factory = vi.fn(() => new Promise<string>((resolve) => void (finish = resolve)));
        const other = vi.fn(() => 'other');

        const results = Promise.all([
          cache.getOrSet('key', factory),
          cache.getOrSet('key', factory),
          cache.getOrSet('other', other),
        ]);
        await vi.waitFor(() => expect(factory).toHaveBeenCalled());
        finish('computed');

        expect(await results).toEqual(['computed', 'computed', 'other']);
        expect(factory).toHaveBeenCalledTimes(1);
        expect(other).toHaveBeenCalledTimes(1);
        expect(remoteStore.set).toHaveBeenCalledTimes(2);
      });

      it('should cache nothing when the factory returns undefined', async () => {
        const cache = createCache();
        const factory = vi.fn(() => undefined);

        expect(await cache.getOrSet('key', factory)).toBeUndefined();
        expect(await cache.getOrSet('key', factory)).toBeUndefined();
        expect(factory).toHaveBeenCalledTimes(2);
        expect(remoteStore.set).not.toHaveBeenCalled();
      });

      it('should give the error of the factory to those that wait for it, and try again next time', async () => {
        const cache = createCache();
        const factory = vi
          .fn<() => Promise<string>>()
          .mockRejectedValueOnce(new Error('unreachable'))
          .mockResolvedValueOnce('computed');

        const results = await Promise.allSettled([
          cache.getOrSet('key', factory),
          cache.getOrSet('key', factory),
        ]);

        expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
        expect((results[0] as PromiseRejectedResult).reason).toEqual(new Error('unreachable'));
        expect(await cache.getOrSet('key', factory)).toEqual('computed');
        expect(factory).toHaveBeenCalledTimes(2);
      });
    });
  });
});
