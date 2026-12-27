import { createHash } from 'crypto';

import { Cache } from '@alliage/cache';
import { ServiceContainer } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager, PostInitEvent, on } from '@alliage/lifecycle';
import { Logger, LoggerFactory } from '@alliage/logger';
import {
  AbstractRequest,
  AdapterPostRequestEvent,
  AdapterPreControllerEvent,
  HTTP_METHOD,
} from '@alliage/webserver';

import { getCacheOptions } from './decorations.js';
import {
  CachedResponse,
  ResponseCacheHitEvent,
  ResponseCachePreLookupEvent,
  ResponseCachePreStoreEvent,
} from './events.js';

/**
 * The priority the cache is looked up with on the PRE_CONTROLLER event: after the listeners
 * that may refuse the request, so that a cached response only goes to who may have it, and
 * before those that prepare the action, which a cached response does not need
 */
export const RESPONSE_CACHE_PRIORITY = 100;

const SCOPE = 'response-cache';

// Where a request that found nothing in the cache keeps what its response will be stored with
const PENDING = '@alliage/response-cache';

// The request headers that say who sends it
const CREDENTIALS = ['authorization', 'cookie'];

interface Pending {
  key: string;
  ttl: number | undefined;
}

interface Services {
  cache: Cache;
  eventManager: EventManager;
  log: Logger;
}

/**
 * The method and the URL, query string included, then a hash of the headers the response
 * depends on: their values (a token, a cookie) have nothing to do in the keys of a store
 */
function createKey(request: AbstractRequest, vary: string[] = []) {
  const key = `response:${request.getMethod()} ${request.getOriginalUrl()}`;
  return vary.length === 0
    ? key
    : `${key} ${createHash('sha256')
        .update(JSON.stringify(vary.map((name) => request.getHeader(name) ?? null)))
        .digest('hex')}`;
}

export default class ResponseCacheModule extends AbstractLifeCycleAwareModule {
  private serviceContainer!: ServiceContainer;

  private services?: Services;

  getEventHandlers() {
    return [
      on(PostInitEvent, this.handlePostInit),
      on(AdapterPreControllerEvent, this.handlePreController, {
        priority: RESPONSE_CACHE_PRIORITY,
      }),
      on(AdapterPostRequestEvent, this.handlePostRequest),
    ];
  }

  handlePostInit = (event: PostInitEvent) => {
    this.serviceContainer = event.getServiceContainer();
  };

  /**
   * Answers the request with the response cached for it, if any
   */
  handlePreController = async (event: AdapterPreControllerEvent) => {
    const request = event.getRequest();
    const response = event.getResponse();
    const controller = event.getController();
    const handler = event.getHandler();
    const options = getCacheOptions(controller, handler);
    // Only what is safe to answer again; and not what a listener that came first answered
    if (!options || request.getMethod() !== HTTP_METHOD.GET || response.isFinished()) {
      return;
    }

    const { cache, eventManager, log } = this.getServices();
    // A response to someone in particular, as far as the module can tell: neither read from
    // the cache nor kept in it, unless the action says that it is the same for everyone or
    // which credentials it depends on
    const varied = options.vary?.map((name) => name.toLowerCase()) ?? [];
    const personal = CREDENTIALS.some(
      (name) => request.getHeader(name) !== undefined && !varied.includes(name),
    );
    if (personal && !options.shared) {
      log.debug('Response not cached for a request with credentials', {
        method: request.getMethod(),
        path: request.getPath(),
      });
      return;
    }

    const preLookupEvent = await eventManager.emit(
      new ResponseCachePreLookupEvent({
        request,
        response,
        controller,
        handler,
        key: createKey(request, options.vary),
      }),
    );
    const key = preLookupEvent.getKey();
    // Said to the caches between the client and the application, cached response or not
    options.vary?.forEach((name) => response.append('Vary', name));

    const entry = await cache.get<CachedResponse>(key);
    if (!entry) {
      request.setExtraPayload<Pending>(PENDING, { key, ttl: options.ttl });
      return;
    }

    response.setStatus(entry.status);
    Object.entries(entry.headers).forEach(([name, value]) => response.setHeader(name, value));
    response.setBody(entry.body as object);
    await eventManager.emit(new ResponseCacheHitEvent({ request, response, key, entry }));
    response.end();
    log.debug('Response served from cache', {
      method: request.getMethod(),
      path: request.getPath(),
    });
  };

  /**
   * Caches the response of a request that found nothing in the cache
   */
  handlePostRequest = async (event: AdapterPostRequestEvent) => {
    const request = event.getRequest();
    const response = event.getResponse();
    const pending = request.getExtraPayload<Pending | undefined>(PENDING);
    if (!pending) {
      return;
    }

    const { cache, eventManager, log } = this.getServices();
    const status = response.getStatus();
    const body = response.getBody();
    const contentType = response.getHeader('Content-Type');
    const preStoreEvent = await eventManager.emit(
      new ResponseCachePreStoreEvent({
        request,
        response,
        key: pending.key,
        entry: {
          status,
          // Nothing else: the other headers are about this request (cookies, CORS, limits)
          headers: contentType === undefined ? {} : { 'Content-Type': String(contentType) },
          body,
        },
        ttl: pending.ttl,
        // A body that was sent without `setBody` is not there to be kept
        cacheable: status >= 200 && status < 300 && body !== undefined,
      }),
    );
    if (!preStoreEvent.getCacheable()) {
      return;
    }

    await cache.set(pending.key, preStoreEvent.getEntry(), { ttl: preStoreEvent.getTtl() });
    log.debug('Response cached', { method: request.getMethod(), path: request.getPath() });
  };

  /**
   * On the first request that needs them: the cache and its store are not built for a
   * script that serves none
   */
  private getServices() {
    this.services ??= {
      cache: this.serviceContainer.getInstanceOf(Cache),
      eventManager: this.serviceContainer.getInstanceOf(EventManager),
      log: this.serviceContainer.getInstanceOf(LoggerFactory).getLogger(SCOPE),
    };
    return this.services;
  }
}

export * from './decorations.js';
export * from './events.js';
