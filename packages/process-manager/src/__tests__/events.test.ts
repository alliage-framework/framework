import { describe, it, expect } from 'vitest';

import {
  PreConfigureEvent,
  PostConfigureEvent,
  PreExecuteEvent,
  PreTerminateEvent,
  PostTerminateEvent,
} from '../events';
import { SIGNAL } from '../process';

// What stands for a process, its configuration and its arguments: the events only carry them
const configure = () => ({ process: { name: 'dummy' }, config: { description: '' }, env: 'test' });
const terminate = () => ({
  process: { name: 'dummy' },
  args: { foo: 'bar' },
  signal: SIGNAL.SIGINT,
  signalPayload: { error: undefined },
  env: 'test',
});

describe('process-manager/events', () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      PreConfigureEvent,
      '@process-manager/PROCESS_EVENT/PRE_CONFIGURE',
      configure(),
      [],
      [],
    ],
    [
      PostConfigureEvent,
      '@process-manager/PROCESS_EVENT/POST_CONFIGURE',
      configure(),
      [],
      [],
    ],
    [
      PreExecuteEvent,
      '@process-manager/PROCESS_EVENT/PRE_EXECUTE',
      { process: { name: 'dummy' }, args: { foo: 'bar' }, env: 'test' },
      ['process'],
      [],
    ],
    [
      PreTerminateEvent,
      '@process-manager/PROCESS_EVENT/PRE_TERMINATE',
      terminate(),
      [],
      [],
    ],
    [
      PostTerminateEvent,
      '@process-manager/PROCESS_EVENT/POST_TERMINATE',
      terminate(),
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
