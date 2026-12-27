import { defineEvent } from '@alliage/lifecycle';

export interface CacheHitEventPayload {
  key: string;
  value: unknown;
}

export class CacheHitEvent extends defineEvent<CacheHitEventPayload>()('@cache/CACHE_EVENTS/HIT', {
  writable: ['value'],
}) {}

export interface CacheKeyEventPayload {
  key: string;
}

export class CacheMissEvent extends defineEvent<CacheKeyEventPayload>()(
  '@cache/CACHE_EVENTS/MISS',
) {}

export interface CacheSetEventPayload {
  key: string;
  value: unknown;
  /**
   * In milliseconds; `undefined` for an entry that does not expire
   */
  ttl: number | undefined;
}

export class CachePreSetEvent extends defineEvent<CacheSetEventPayload>()(
  '@cache/CACHE_EVENTS/PRE_SET',
  { writable: ['value', 'ttl'] },
) {}

export class CachePostSetEvent extends defineEvent<CacheSetEventPayload>()(
  '@cache/CACHE_EVENTS/POST_SET',
) {}

export class CachePostDeleteEvent extends defineEvent<CacheKeyEventPayload>()(
  '@cache/CACHE_EVENTS/POST_DELETE',
) {}

export interface CacheClearEventPayload {
  /**
   * Name of the store that was emptied
   */
  store: string;
}

export class CachePostClearEvent extends defineEvent<CacheClearEventPayload>()(
  '@cache/CACHE_EVENTS/POST_CLEAR',
) {}
