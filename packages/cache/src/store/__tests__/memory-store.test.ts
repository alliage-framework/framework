import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { AbstractCacheStore, MEMORY_STORE_NAME, MemoryCacheStore } from '..';

describe('cache/store/memory-store', () => {
  describe('MemoryCacheStore', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should be a cache store named "memory"', () => {
      const store = new MemoryCacheStore(10);

      expect(store).toBeInstanceOf(AbstractCacheStore);
      expect(store.getName()).toEqual('memory');
      expect(MEMORY_STORE_NAME).toEqual('memory');
    });

    it('should give back what was set, and undefined for what was not', () => {
      const store = new MemoryCacheStore(10);
      store.set('string', 'value');
      store.set('object', { id: 1 });
      store.set('null', null);
      store.set('zero', 0);

      expect(store.get('string')).toEqual('value');
      expect(store.get('object')).toEqual({ id: 1 });
      expect(store.get('null')).toBeNull();
      expect(store.get('zero')).toBe(0);
      expect(store.get('unknown')).toBeUndefined();
    });

    it('should replace the value and the TTL of a key that is set again', () => {
      const store = new MemoryCacheStore(10);
      store.set('key', 'first', 1000);
      store.set('key', 'second');
      vi.advanceTimersByTime(5000);

      expect(store.get('key')).toEqual('second');
    });

    it('should keep copies: what is done to a value stays out of the store', () => {
      const store = new MemoryCacheStore(10);
      const value = { tags: ['a'] };
      store.set('key', value);
      value.tags.push('changed after set');
      (store.get('key') as typeof value).tags.push('changed after get');

      expect(store.get('key')).toEqual({ tags: ['a'] });
    });

    it('should forget an entry once its TTL has passed', () => {
      const store = new MemoryCacheStore(10);
      store.set('short', 'value', 1000);
      store.set('long', 'value', 5000);
      store.set('forever', 'value');

      vi.advanceTimersByTime(999);
      expect(store.get('short')).toEqual('value');

      vi.advanceTimersByTime(1);
      expect(store.get('short')).toBeUndefined();
      expect(store.get('long')).toEqual('value');

      vi.advanceTimersByTime(1000 * 60 * 60 * 24 * 365);
      expect(store.get('long')).toBeUndefined();
      expect(store.get('forever')).toEqual('value');
    });

    it('should forget the least recently used entry above the maximum', () => {
      const store = new MemoryCacheStore(2);
      store.set('a', 1);
      store.set('b', 2);
      // Used: "b" is now the one that was not for the longest
      store.get('a');
      store.set('c', 3);

      expect(store.get('a')).toBe(1);
      expect(store.get('b')).toBeUndefined();
      expect(store.get('c')).toBe(3);
    });

    it('should not count a key that is set again as a new entry', () => {
      const store = new MemoryCacheStore(2);
      store.set('a', 1);
      store.set('b', 2);
      store.set('a', 3);

      expect(store.get('a')).toBe(3);
      expect(store.get('b')).toBe(2);
    });

    it('should delete an entry', () => {
      const store = new MemoryCacheStore(10);
      store.set('a', 1);
      store.set('b', 2);
      store.delete('a');
      store.delete('unknown');

      expect(store.get('a')).toBeUndefined();
      expect(store.get('b')).toBe(2);
    });

    it('should remove every entry', () => {
      const store = new MemoryCacheStore(10);
      store.set('a', 1);
      store.set('b', 2);
      store.clear();

      expect(store.get('a')).toBeUndefined();
      expect(store.get('b')).toBeUndefined();
    });
  });
});
