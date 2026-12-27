import { describe, it, expect } from 'vitest';

import { GuardDeniedEvent, GuardPostActivateEvent, GuardPreActivateEvent } from '../events';

describe('guard/events', () => {
  // What stands for the request and the action: the events only carry them
  const context = () => ({
    request: { name: 'request' },
    response: { name: 'response' },
    controller: { name: 'controller' },
    handler: () => {},
    adapter: 'test-adapter',
  });

  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      GuardPreActivateEvent,
      '@guard/GUARD_EVENTS/PRE_ACTIVATE',
      { ...context(), guards: [{ name: 'guard' }] },
      ['guards'],
      ['guards'],
    ],
    [
      GuardPostActivateEvent,
      '@guard/GUARD_EVENTS/POST_ACTIVATE',
      { ...context(), guards: [{ name: 'guard' }] },
      [],
      ['guards'],
    ],
    [
      GuardDeniedEvent,
      '@guard/GUARD_EVENTS/DENIED',
      { ...context(), guard: { name: 'guard' }, status: 403, body: 'Forbidden' },
      ['status', 'body'],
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
