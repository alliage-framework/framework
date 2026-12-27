export interface Window {
  /**
   * Number of requests counted in the window, this one included
   */
  hits: number;
  /**
   * When the window ends, in milliseconds since the epoch
   */
  expiresAt: number;
}

/**
 * Where the requests are counted. A storage is a service extending this class; the one named
 * by the `storage` option of the configuration is used.
 */
export abstract class AbstractThrottlerStorage {
  /**
   * The name the configuration selects the storage with
   */
  abstract getName(): string;

  /**
   * Counts one more request under the key, in one step: two requests counted at the same
   * time must never get the same number. The first request of a key opens a window of `ttl`
   * milliseconds; once it has ended, the next one opens another.
   */
  abstract increment(key: string, ttl: number): Promise<Window> | Window;
}
