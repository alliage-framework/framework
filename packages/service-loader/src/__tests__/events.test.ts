import { describe, it, expect } from 'vitest';

import {
  ServiceLoaderBeforeAllEvent,
  ServiceLoaderAfterAllEvent,
  ServiceLoaderBeforeOneEvent,
  ServiceLoaderAfterOneEvent,
} from '../events';

class DummyService {}

describe('service-loader/events', () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      ServiceLoaderBeforeAllEvent,
      '@service-loader/SERVICE_LOADER_EVENTS/BEFORE_ALL',
      { basePath: '/src', paths: ['services/**/*'], exclude: ['**/*.test.js'] },
      ['paths', 'exclude'],
      ['paths', 'exclude'],
    ],
    [
      ServiceLoaderAfterAllEvent,
      '@service-loader/SERVICE_LOADER_EVENTS/AFTER_ALL',
      { basePath: '/src', paths: ['services/**/*'], exclude: ['**/*.test.js'] },
      [],
      ['paths', 'exclude'],
    ],
    [
      ServiceLoaderBeforeOneEvent,
      '@service-loader/SERVICE_LOADER_EVENTS/BEFORE_ONE',
      { modulePath: '/src/dummy.js', name: 'dummy', constructor: DummyService, dependencies: [] },
      ['constructor', 'dependencies'],
      ['dependencies'],
    ],
    [
      ServiceLoaderAfterOneEvent,
      '@service-loader/SERVICE_LOADER_EVENTS/AFTER_ONE',
      { modulePath: '/src/dummy.js', name: 'dummy', constructor: DummyService, dependencies: [] },
      [],
      ['dependencies'],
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
