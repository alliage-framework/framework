import { describe, it, expect } from 'vitest';

import { schema } from '../config';
import { LoggerPostConfigureEvent, LoggerPreConfigureEvent } from '../events';

describe('logger/events', () => {
  // Each row: the class, its name, a payload, the writable fields
  const EVENTS: [any, string, Record<string, any>, string[]][] = [
    [
      LoggerPreConfigureEvent,
      '@logger/LOGGER_EVENTS/PRE_CONFIGURE',
      { config: schema.parse({}) },
      ['config'],
    ],
    [
      LoggerPostConfigureEvent,
      '@logger/LOGGER_EVENTS/POST_CONFIGURE',
      { config: schema.parse({}) },
      [],
    ],
  ];

  // The accessors come from defineEvent (tested in @alliage/lifecycle): what is checked here is
  // what each declaration says, the name, the fields and which of them are writable
  const accessor = (prefix: string, key: string) =>
    `${prefix}${key[0].toUpperCase()}${key.slice(1)}`;

  it.each(EVENTS)('%o', (EventClass, type, payload, writable) => {
    const event = new EventClass(payload);
    const keys = Object.keys(payload);

    expect(EventClass.type).toEqual(type);
    expect(event.getType()).toEqual(type);
    keys.forEach((key) => expect(event[accessor('get', key)]()).toBe(payload[key]));
    expect(keys.filter((key) => typeof event[accessor('set', key)] === 'function')).toEqual(
      writable,
    );

    writable.forEach((key) => {
      const value = schema.parse({ level: 'debug' });
      expect(event[accessor('set', key)](value)).toBe(event);
      expect(event[accessor('get', key)]()).toBe(value);
    });
  });
});
