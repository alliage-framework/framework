import { describe, it, expect } from 'vitest';

import {
  CacheHitEvent,
  CacheMissEvent,
  CachePostClearEvent,
  CachePostDeleteEvent,
  CachePostSetEvent,
  CachePreSetEvent,
} from '../events';

describe('cache/events', () => {
  // Each row: the class, its name, a payload, the writable fields
  const EVENTS: [any, string, Record<string, any>, string[]][] = [
    [CacheHitEvent, '@cache/CACHE_EVENTS/HIT', { key: 'user:1', value: { id: 1 } }, ['value']],
    [CacheMissEvent, '@cache/CACHE_EVENTS/MISS', { key: 'user:1' }, []],
    [
      CachePreSetEvent,
      '@cache/CACHE_EVENTS/PRE_SET',
      { key: 'user:1', value: { id: 1 }, ttl: 1000 },
      ['value', 'ttl'],
    ],
    [
      CachePostSetEvent,
      '@cache/CACHE_EVENTS/POST_SET',
      { key: 'user:1', value: { id: 1 }, ttl: undefined },
      [],
    ],
    [CachePostDeleteEvent, '@cache/CACHE_EVENTS/POST_DELETE', { key: 'user:1' }, []],
    [CachePostClearEvent, '@cache/CACHE_EVENTS/POST_CLEAR', { store: 'memory' }, []],
  ];

  // The accessors come from defineEvent (tested in @alliage/lifecycle): what is checked here is
  // what each declaration says, the name, the fields and which of them are writable
  const accessor = (prefix: string, key: string) => `${prefix}${key[0].toUpperCase()}${key.slice(1)}`;

  it.each(EVENTS)('%o', (EventClass, type, payload, writable) => {
    const event = new EventClass(payload);
    const keys = Object.keys(payload);

    expect(EventClass.type).toEqual(type);
    expect(event.getType()).toEqual(type);
    keys.forEach((key) => expect(event[accessor('get', key)]()).toBe(payload[key]));
    expect(keys.filter((key) => typeof event[accessor('set', key)] === 'function')).toEqual(writable);

    writable.forEach((key) => {
      const value = { changed: key };
      expect(event[accessor('set', key)](value)).toBe(event);
      expect(event[accessor('get', key)]()).toBe(value);
    });
  });
});
