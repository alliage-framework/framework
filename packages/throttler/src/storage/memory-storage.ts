import { AbstractThrottlerStorage, Window } from './abstract-storage.js';

export const MEMORY_STORAGE_NAME = 'memory';

// How often the windows that have ended are forgotten, in milliseconds
const SWEEP_INTERVAL = 60000;

/**
 * Counts the requests in the memory of the process: each instance of the application has
 * its own counts.
 */
export class MemoryThrottlerStorage extends AbstractThrottlerStorage {
  private windows = new Map<string, Window>();

  private nextSweepAt = 0;

  getName() {
    return MEMORY_STORAGE_NAME;
  }

  increment(key: string, ttl: number) {
    const now = Date.now();
    this.sweep(now);

    let window = this.windows.get(key);
    if (!window || window.expiresAt <= now) {
      window = { hits: 0, expiresAt: now + ttl };
      this.windows.set(key, window);
    }
    window.hits += 1;
    return { ...window };
  }

  /**
   * Forgets the windows that have ended: a client that does not come back would otherwise
   * keep its own forever. Done while counting, now and then, rather than by a timer the
   * process would have to stop
   */
  private sweep(now: number) {
    if (now < this.nextSweepAt) {
      return;
    }
    this.nextSweepAt = now + SWEEP_INTERVAL;
    this.windows.forEach((window, key) => {
      if (window.expiresAt <= now) {
        this.windows.delete(key);
      }
    });
  }
}
