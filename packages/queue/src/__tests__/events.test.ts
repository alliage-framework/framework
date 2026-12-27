import { describe, it, expect } from 'vitest';

import {
  QueueJobFailedEvent,
  QueueJobPostProcessEvent,
  QueueJobPreProcessEvent,
  QueuePostSendEvent,
  QueuePreSendEvent,
  QueueWorkerPostStartEvent,
  QueueWorkerPreStartEvent,
} from '../events';

describe('queue/events', () => {
  // What stands for a job and its processor: the events only carry them
  const job = () => ({ id: '1', name: 'welcome' });
  const processor = () => ({ name: 'processor' });

  // Each row: the class, its name, a payload, the writable fields
  const EVENTS: [any, string, Record<string, any>, string[]][] = [
    [
      QueuePreSendEvent,
      '@queue/QUEUE_EVENTS/PRE_SEND',
      { queue: 'emails', name: 'welcome', data: { to: 'jane' }, delay: 0, native: { priority: 1 } },
      ['data', 'delay', 'native'],
    ],
    [
      QueuePostSendEvent,
      '@queue/QUEUE_EVENTS/POST_SEND',
      { queue: 'emails', id: '1', name: 'welcome', data: { to: 'jane' }, delay: 0 },
      [],
    ],
    [
      QueueWorkerPreStartEvent,
      '@queue/WORKER_EVENTS/PRE_START',
      { queue: 'emails', concurrency: 2 },
      ['concurrency'],
    ],
    [
      QueueWorkerPostStartEvent,
      '@queue/WORKER_EVENTS/POST_START',
      { queue: 'emails', concurrency: 2 },
      [],
    ],
    [
      QueueJobPreProcessEvent,
      '@queue/JOB_EVENTS/PRE_PROCESS',
      { job: job(), processor: processor() },
      [],
    ],
    [
      QueueJobPostProcessEvent,
      '@queue/JOB_EVENTS/POST_PROCESS',
      { job: job(), processor: processor(), result: { sent: true } },
      [],
    ],
    [
      QueueJobFailedEvent,
      '@queue/JOB_EVENTS/FAILED',
      { job: job(), error: new Error('failed'), retry: true, delay: 1000 },
      ['retry', 'delay'],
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
