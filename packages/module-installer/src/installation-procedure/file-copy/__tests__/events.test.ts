import { describe, it, expect } from 'vitest';

import {
  FileCopyBeforeCopyAllEvent,
  FileCopyAfterCopyAllEvent,
  FileCopyBeforeCopyFileEvent,
  FileCopyAfterCopyFileEvent,
} from '../events';

describe('module-installer/installation-procedures/file-copy/events', () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      FileCopyBeforeCopyAllEvent,
      '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_ALL',
      { modulePath: '/module', filesToCopy: [['base-files/*', 'config/']] },
      ['modulePath', 'filesToCopy'],
      ['filesToCopy'],
    ],
    [
      FileCopyAfterCopyAllEvent,
      '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_ALL',
      { modulePath: '/module', copiedFiles: [['/module/base-files/a.yaml', '/config/a.yaml']] },
      [],
      ['copiedFiles'],
    ],
    [
      FileCopyBeforeCopyFileEvent,
      '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_FILE',
      { modulePath: '/module', sourceFile: '/module/base-files/a.yaml', destination: '/config' },
      ['sourceFile', 'destination'],
      [],
    ],
    [
      FileCopyAfterCopyFileEvent,
      '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_FILE',
      { modulePath: '/module', sourceFile: '/module/base-files/a.yaml', destination: '/config' },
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
