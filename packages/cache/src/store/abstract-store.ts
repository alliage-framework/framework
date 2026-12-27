/**
 * Where the entries of the cache are kept. A store is a service extending this class; the
 * one named by the `store` option of the configuration is used.
 *
 * It only stores: the default TTL, the events and the computations in progress belong to the
 * `Cache` service, which is what the rest of the application uses.
 */
export abstract class AbstractCacheStore {
  /**
   * The name the configuration selects the store with
   */
  abstract getName(): string;

  /**
   * The value of an entry, `undefined` when there is none or when it has expired
   */
  abstract get(key: string): Promise<unknown> | unknown;

  /**
   * @param ttl How long the entry is kept, in milliseconds; it does not expire without one
   */
  abstract set(key: string, value: unknown, ttl?: number): Promise<void> | void;

  abstract delete(key: string): Promise<void> | void;

  /**
   * Removes every entry
   */
  abstract clear(): Promise<void> | void;
}
