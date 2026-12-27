import { AbstractCacheStore } from './abstract-store.js';

export const MEMORY_STORE_NAME = 'memory';

interface Entry {
  value: unknown;
  expiresAt: number;
}

/**
 * Keeps the entries in the memory of the process: nothing to install, nothing shared with the
 * other instances of the application, nothing left after a restart.
 */
export class MemoryCacheStore extends AbstractCacheStore {
  // From the least recently used to the most: a Map keeps its keys in insertion order
  private entries = new Map<string, Entry>();

  /**
   * @param maxEntries Number of entries above which the least recently used one is forgotten
   */
  constructor(private maxEntries: number) {
    super();
  }

  getName() {
    return MEMORY_STORE_NAME;
  }

  get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) {
      return undefined;
    }
    this.entries.delete(key);
    if (entry.expiresAt <= Date.now()) {
      return undefined;
    }
    this.entries.set(key, entry);
    // A copy, as a store that serializes gives: what the caller does to it stays out of the cache
    return structuredClone(entry.value);
  }

  set(key: string, value: unknown, ttl = Infinity) {
    this.entries.delete(key);
    this.entries.set(key, { value: structuredClone(value), expiresAt: Date.now() + ttl });
    if (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value as string);
    }
  }

  delete(key: string) {
    this.entries.delete(key);
  }

  clear() {
    this.entries.clear();
  }
}
