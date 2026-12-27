import { EventManager } from '@alliage/lifecycle';
import { Logger } from '@alliage/logger';

import { Config } from './config.js';
import { UnknownCacheStoreError } from './errors.js';
import {
  CacheHitEvent,
  CacheMissEvent,
  CachePostClearEvent,
  CachePostDeleteEvent,
  CachePostSetEvent,
  CachePreSetEvent,
} from './events.js';
import { AbstractCacheStore } from './store/index.js';

export interface SetOptions {
  /**
   * How long the entry is kept, in milliseconds: the one of the configuration by default,
   * `Infinity` for an entry that does not expire
   */
  ttl?: number;
}

/**
 * What an application caches with, whatever the store the configuration selected
 */
export class Cache {
  private store: AbstractCacheStore;

  // The computations of `getOrSet` that are not done yet, by key
  private pending = new Map<string, Promise<unknown>>();

  constructor(
    private config: Config,
    stores: AbstractCacheStore[],
    private eventManager: EventManager,
    log: Logger,
  ) {
    const store = stores.find((candidate) => candidate.getName() === config.store);
    if (!store) {
      throw new UnknownCacheStoreError(
        config.store,
        stores.map((candidate) => candidate.getName()),
      );
    }
    this.store = store;
    log.debug('Cache store selected', { store: config.store });
  }

  /**
   * The value cached under the key, `undefined` when there is none or when it has expired
   */
  async get<T = unknown>(key: string): Promise<T | undefined> {
    const value = await this.store.get(key);
    if (value === undefined) {
      await this.eventManager.emit(new CacheMissEvent({ key }));
      return undefined;
    }
    const hit = await this.eventManager.emit(new CacheHitEvent({ key, value }));
    return hit.getValue() as T;
  }

  async set(key: string, value: unknown, options: SetOptions = {}) {
    const preSet = await this.eventManager.emit(
      new CachePreSetEvent({ key, value, ttl: options.ttl ?? this.config.ttl }),
    );
    const payload = { key, value: preSet.getValue(), ttl: preSet.getTtl() };
    // What `get` answers for a missing key: cached, it could not be told from it
    if (payload.value === undefined) {
      throw new TypeError(`"undefined" cannot be cached (key "${key}"): use "null" instead`);
    }
    if (payload.ttl !== undefined && !(payload.ttl > 0)) {
      throw new RangeError(`The TTL of a cache entry must be a positive number (key "${key}")`);
    }
    await this.store.set(key, payload.value, payload.ttl);
    await this.eventManager.emit(new CachePostSetEvent(payload));
  }

  async delete(key: string) {
    await this.store.delete(key);
    await this.eventManager.emit(new CachePostDeleteEvent({ key }));
  }

  /**
   * Removes every entry of the store
   */
  async clear() {
    await this.store.clear();
    await this.eventManager.emit(new CachePostClearEvent({ store: this.config.store }));
  }

  /**
   * The value cached under the key or, when there is none, the one the factory returns, which
   * is then cached. Those that ask for the same key while the factory runs share its result;
   * a factory that returns `undefined` caches nothing.
   */
  async getOrSet<T>(key: string, factory: () => Promise<T> | T, options?: SetOptions): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== undefined) {
      return cached;
    }
    let pending = this.pending.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = (async () => {
        const value = await factory();
        if (value !== undefined) {
          await this.set(key, value, options);
        }
        return value;
      })().finally(() => this.pending.delete(key));
      this.pending.set(key, pending);
    }
    return pending;
  }
}
