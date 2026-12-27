import { defineEvent } from '@alliage/lifecycle';
import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  RouteHandler,
} from '@alliage/webserver';

/**
 * What is kept of a response
 */
export interface CachedResponse {
  status: number;
  /**
   * The headers to answer with again: only the content type by default
   */
  headers: Record<string, string>;
  body: unknown;
}

export interface ResponseCachePreLookupEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  controller: AbstractController;
  handler: RouteHandler;
  /**
   * What the response is cached under: the requests of the same key get the same response
   */
  key: string;
}

export class ResponseCachePreLookupEvent extends defineEvent<ResponseCachePreLookupEventPayload>()(
  '@response-cache/RESPONSE_CACHE_EVENTS/PRE_LOOKUP',
  { writable: ['key'] },
) {}

export interface ResponseCacheHitEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  key: string;
  entry: CachedResponse;
}

export class ResponseCacheHitEvent extends defineEvent<ResponseCacheHitEventPayload>()(
  '@response-cache/RESPONSE_CACHE_EVENTS/HIT',
  { frozen: ['entry'] },
) {}

export interface ResponseCachePreStoreEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  key: string;
  entry: CachedResponse;
  /**
   * In milliseconds; `undefined` for the default of the cache
   */
  ttl: number | undefined;
  /**
   * Whether the response is cached: by default, when its status is a 2xx one and its body
   * was set with `setBody`
   */
  cacheable: boolean;
}

export class ResponseCachePreStoreEvent extends defineEvent<ResponseCachePreStoreEventPayload>()(
  '@response-cache/RESPONSE_CACHE_EVENTS/PRE_STORE',
  { writable: ['entry', 'ttl', 'cacheable'] },
) {}
