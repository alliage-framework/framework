import { describe, it, expect } from 'vitest';

import {
  ResponseCacheHitEvent,
  ResponseCachePreLookupEvent,
  ResponseCachePreStoreEvent,
} from '../events';

describe('response-cache/events', () => {
  // What stands for the request and the response: the events only carry them
  const exchange = () => ({ request: { name: 'request' }, response: { name: 'response' } });
  const entry = () => ({ status: 200, headers: {}, body: 'cached' });

  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      ResponseCachePreLookupEvent,
      '@response-cache/RESPONSE_CACHE_EVENTS/PRE_LOOKUP',
      { ...exchange(), controller: { name: 'controller' }, handler: () => {}, key: 'key' },
      ['key'],
      [],
    ],
    [
      ResponseCacheHitEvent,
      '@response-cache/RESPONSE_CACHE_EVENTS/HIT',
      { ...exchange(), key: 'key', entry: entry() },
      [],
      ['entry'],
    ],
    [
      ResponseCachePreStoreEvent,
      '@response-cache/RESPONSE_CACHE_EVENTS/PRE_STORE',
      { ...exchange(), key: 'key', entry: entry(), ttl: 1000, cacheable: true },
      ['entry', 'ttl', 'cacheable'],
      [],
    ],
  ];

  // The accessors come from defineEvent (tested in @alliage/lifecycle): what is checked here is
  // what each declaration says, the name, the fields and which of them are writable or frozen
  const accessor = (prefix: string, key: string) => `${prefix}${key[0].toUpperCase()}${key.slice(1)}`;

  it.each(EVENTS)('%o', (EventClass, type, payload, writable, frozen) => {
    const event = new EventClass(payload);
    const keys = Object.keys(payload);

    expect(EventClass.type).toEqual(type);
    expect(event.getType()).toEqual(type);
    keys.forEach((key) => expect(event[accessor('get', key)]()).toBe(payload[key]));
    expect(keys.filter((key) => typeof event[accessor('set', key)] === 'function')).toEqual(writable);
    expect(
      keys.filter((key) => typeof payload[key] === 'object' && Object.isFrozen(payload[key])),
    ).toEqual(frozen);

    writable.forEach((key) => {
      const value = { changed: key };
      expect(event[accessor('set', key)](value)).toBe(event);
      expect(event[accessor('get', key)]()).toBe(value);
    });
  });
});
