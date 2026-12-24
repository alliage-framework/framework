import { describe, it, expect } from 'vitest';

import {
  BuilderBeforeAllTasksEvent,
  BuilderAfterAllTasksEvent,
  BuilderBeforeTaskEvent,
  BuilderAfterTaskEvent,
} from '../event';

// What stands for a task: the events only carry it
const task = () => ({ name: 'dummy-task' });

describe('builder/events', () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      BuilderBeforeAllTasksEvent,
      '@builder/BUILDER_EVENTS/BEFORE_ALL_TASKS',
      { config: { tasks: [] }, tasks: { dummy: task() } },
      ['config'],
      ['config', 'tasks'],
    ],
    [
      BuilderAfterAllTasksEvent,
      '@builder/BUILDER_EVENTS/AFTER_ALL_TASKS',
      { config: { tasks: [] }, tasks: { dummy: task() } },
      [],
      ['config', 'tasks'],
    ],
    [
      BuilderBeforeTaskEvent,
      '@builder/BUILDER_EVENTS/BEFORE_TASK',
      { task: task(), params: { foo: 'bar' }, description: 'A task' },
      ['params', 'description'],
      ['params'],
    ],
    [
      BuilderAfterTaskEvent,
      '@builder/BUILDER_EVENTS/AFTER_TASK',
      { task: task(), params: { foo: 'bar' }, description: 'A task' },
      [],
      ['params'],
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
