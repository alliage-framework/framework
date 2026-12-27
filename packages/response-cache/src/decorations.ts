import { AbstractController, RouteHandler, defineRouteMetadata } from '@alliage/webserver';

export interface CacheResponseOptions {
  /**
   * How long a response is kept, in milliseconds: the default of the cache without it
   */
  ttl?: number;
  /**
   * The request headers a response depends on: two requests that differ by one of them do
   * not share a cached response
   */
  vary?: string[];
  /**
   * Whether the response is the same whoever asks. A request that carries credentials (an
   * `Authorization` or a `Cookie` header that `vary` does not list) is only answered from
   * the cache, and its response only cached, when it is
   */
  shared?: boolean;
}

const options = defineRouteMetadata<CacheResponseOptions | false>();

/**
 * Caches the responses of an action, or of every action of a controller, to GET requests
 */
export function CacheResponse({ ttl, vary, shared }: CacheResponseOptions = {}) {
  // Checked when the class is defined rather than when the first response is cached
  if (ttl !== undefined && !(ttl > 0)) {
    throw new RangeError('The TTL of a cached response must be a positive number');
  }
  return options.decorate({ ttl, vary, shared });
}

/**
 * Leaves an action, or every action of a controller, out of what `@CacheResponse` covers
 */
export function SkipCacheResponse() {
  return options.decorate(false);
}

/**
 * How the responses of an action are cached: what decorates the action, or else its
 * controller. `undefined` when they are not
 */
export function getCacheOptions(controller: AbstractController, handler: RouteHandler) {
  return options.get(controller, handler).at(-1) || undefined;
}
