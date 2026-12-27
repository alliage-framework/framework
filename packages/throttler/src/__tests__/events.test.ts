import { describe, it, expect } from 'vitest';

import {
  ThrottlerLimitExceededEvent,
  ThrottlerPostCheckEvent,
  ThrottlerPreCheckEvent,
} from '../events';

describe('throttler/events', () => {
  // What stands for the request and the response: the events only carry them
  const exchange = () => ({ request: { name: 'request' }, response: { name: 'response' } });
  const usage = () => ({ name: 'default', limit: 2, hits: 3, expiresAt: 1000 });

  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      ThrottlerPreCheckEvent,
      '@throttler/THROTTLER_EVENTS/PRE_CHECK',
      {
        ...exchange(),
        controller: undefined,
        handler: undefined,
        route: 'GET /items',
        tracker: '127.0.0.1',
        limits: { default: { limit: 2, ttl: 1000 } },
      },
      ['route', 'tracker', 'limits'],
      ['limits'],
    ],
    [
      ThrottlerPostCheckEvent,
      '@throttler/THROTTLER_EVENTS/POST_CHECK',
      { ...exchange(), route: 'GET /items', tracker: '127.0.0.1', usages: [usage()] },
      [],
      ['usages'],
    ],
    [
      ThrottlerLimitExceededEvent,
      '@throttler/THROTTLER_EVENTS/LIMIT_EXCEEDED',
      {
        ...exchange(),
        route: 'GET /items',
        tracker: '127.0.0.1',
        usage: usage(),
        status: 429,
        body: 'Too Many Requests',
      },
      ['status', 'body'],
      ['usage'],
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
