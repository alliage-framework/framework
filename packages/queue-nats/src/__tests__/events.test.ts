import { describe, it, expect } from 'vitest';

import { NatsConsumerPreCreateEvent, NatsStreamPreCreateEvent } from '../events';

describe('queue-nats/events', () => {
  // Each row: the class, its name, a payload, the writable fields
  const EVENTS: [any, string, Record<string, any>, string[]][] = [
    [
      NatsStreamPreCreateEvent,
      '@queue-nats/STREAM_EVENTS/PRE_CREATE',
      { config: { name: 'JOBS' } },
      ['config'],
    ],
    [
      NatsConsumerPreCreateEvent,
      '@queue-nats/CONSUMER_EVENTS/PRE_CREATE',
      { queue: 'emails', config: { durable_name: 'emails' } },
      ['config'],
    ],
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
