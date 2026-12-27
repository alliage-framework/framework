import { describe, it, expect } from 'vitest';

import { BullMQQueuePreCreateEvent, BullMQWorkerPreCreateEvent } from '../events';

describe('queue-bullmq/events', () => {
  // Each row: the class, its name, a payload, the writable fields
  const EVENTS: [any, string, Record<string, any>, string[]][] = [
    [
      BullMQQueuePreCreateEvent,
      '@queue-bullmq/QUEUE_EVENTS/PRE_CREATE',
      { queue: 'emails', options: { connection: {} } },
      ['options'],
    ],
    [
      BullMQWorkerPreCreateEvent,
      '@queue-bullmq/WORKER_EVENTS/PRE_CREATE',
      { queue: 'emails', options: { connection: {}, concurrency: 2 } },
      ['options'],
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
