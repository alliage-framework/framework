import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { AbstractThrottlerStorage, MEMORY_STORAGE_NAME, MemoryThrottlerStorage } from '..';

describe('throttler/storage/memory-storage', () => {
  describe('MemoryThrottlerStorage', () => {
    const NOW = 1700000000000;

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should be a throttler storage named "memory"', () => {
      const storage = new MemoryThrottlerStorage();

      expect(storage).toBeInstanceOf(AbstractThrottlerStorage);
      expect(storage.getName()).toEqual('memory');
      expect(MEMORY_STORAGE_NAME).toEqual('memory');
    });

    it('should count the requests of a key in the window its first request opened', () => {
      const storage = new MemoryThrottlerStorage();

      expect(storage.increment('a', 1000)).toEqual({ hits: 1, expiresAt: NOW + 1000 });
      vi.advanceTimersByTime(400);
      expect(storage.increment('a', 1000)).toEqual({ hits: 2, expiresAt: NOW + 1000 });
      expect(storage.increment('b', 5000)).toEqual({ hits: 1, expiresAt: NOW + 400 + 5000 });
      vi.advanceTimersByTime(599);
      expect(storage.increment('a', 1000)).toEqual({ hits: 3, expiresAt: NOW + 1000 });
    });

    it('should open another window once the previous one has ended', () => {
      const storage = new MemoryThrottlerStorage();
      storage.increment('a', 1000);
      storage.increment('a', 1000);
      vi.advanceTimersByTime(1000);

      expect(storage.increment('a', 1000)).toEqual({ hits: 1, expiresAt: NOW + 2000 });
    });

    it('should not let what it returned be used to change its counts', () => {
      const storage = new MemoryThrottlerStorage();
      storage.increment('a', 1000).hits = 100;

      expect(storage.increment('a', 1000).hits).toBe(2);
    });

    it('should forget, now and then, the windows that have ended', () => {
      const storage = new MemoryThrottlerStorage();
      const windows = (storage as unknown as { windows: Map<string, unknown> }).windows;
      storage.increment('short', 1000);
      storage.increment('long', 1000 * 60 * 60);

      // Ended, but the next sweep is not due
      vi.advanceTimersByTime(30000);
      storage.increment('other', 1000);
      expect([...windows.keys()]).toEqual(['short', 'long', 'other']);

      vi.advanceTimersByTime(30000);
      storage.increment('last', 1000);
      expect([...windows.keys()]).toEqual(['long', 'last']);
    });
  });
});
