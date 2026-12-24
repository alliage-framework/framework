import { describe, it, expect } from 'vitest';

import {
  AdapterPreRequestEvent,
  AdapterPostRequestEvent,
  AdapterNotFoundEvent,
  AdapterPreControllerEvent,
  AdapterPostControllerEvent,
  AdapterServerInitializedEvent,
  AdapterServerStartedEvent,
  AdapterServerStoppedEvent,
} from '../events';

// What stands for the request, the response, the controller and the server: the events only
// carry them
const request = () => ({ request: { path: '/' }, response: { status: 200 }, adapter: 'dummy' });
const controller = () => ({ controller: { name: 'controller' }, handler: () => {}, ...request() });

describe('webserver/adapter/events', () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      AdapterPreRequestEvent,
      '@webserver/ADAPTER_EVENTS/PRE_REQUEST',
      request(),
      [],
      [],
    ],
    [
      AdapterPostRequestEvent,
      '@webserver/ADAPTER_EVENTS/POST_REQUEST',
      request(),
      [],
      [],
    ],
    [
      AdapterNotFoundEvent,
      '@webserver/ADAPTER_EVENTS/NOT_FOUND',
      request(),
      [],
      [],
    ],
    [
      AdapterPreControllerEvent,
      '@webserver/ADAPTER_EVENTS/PRE_CONTROLLER',
      { ...controller(), arguments: ['argument'] },
      ['arguments'],
      [],
    ],
    [
      AdapterPostControllerEvent,
      '@webserver/ADAPTER_EVENTS/POST_CONTROLLER',
      { ...controller(), returnedValue: { foo: 'bar' } },
      [],
      [],
    ],
    [
      AdapterServerInitializedEvent,
      '@webserver/ADAPTER_EVENTS/SERVER_INITIALIZED',
      { options: { port: 8080 }, adapter: 'dummy', server: { listening: false } },
      [],
      [],
    ],
    [
      AdapterServerStartedEvent,
      '@webserver/ADAPTER_EVENTS/SERVER_STARTED',
      { options: { port: 8080 }, adapter: 'dummy' },
      [],
      [],
    ],
    [
      AdapterServerStoppedEvent,
      '@webserver/ADAPTER_EVENTS/SERVER_STOPPED',
      { adapter: 'dummy' },
      [],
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
