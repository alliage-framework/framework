import { describe, it, expect } from 'vitest';

import {
  InstallationPhasesInitEvent,
  InstallationPhaseStartEvent,
  InstallationPhaseEndEvent,
  InstallationSchemaValidationEvent,
  ModuleUninstalledEvent,
} from '../events';

describe('module-installer/events', () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      InstallationPhasesInitEvent,
      '@module-installer/EVENTS/BEFORE_COPY_ALL',
      { availablePhases: ['a', 'b'], defaultPhases: ['a'], env: 'test' },
      ['availablePhases', 'defaultPhases'],
      ['availablePhases', 'defaultPhases'],
    ],
    [
      InstallationPhaseStartEvent,
      '@module-installer/EVENTS/PHASE_START',
      {
        moduleName: 'dummy-module',
        modulePath: '/node_modules/dummy-module',
        packageInfo: { name: 'dummy-module' },
        manifest: { type: 'module', dependencies: [] },
        currentPhase: 'procedures',
        nextPhases: ['registration'],
        env: 'test',
      },
      ['manifest', 'currentPhase', 'nextPhases'],
      ['packageInfo', 'manifest', 'nextPhases'],
    ],
    [
      InstallationPhaseEndEvent,
      '@module-installer/EVENTS/PHASE_END',
      {
        moduleName: 'dummy-module',
        modulePath: '/node_modules/dummy-module',
        packageInfo: { name: 'dummy-module' },
        manifest: { type: 'module', dependencies: [] },
        currentPhase: 'procedures',
        nextPhases: ['registration'],
        env: 'test',
      },
      [],
      ['packageInfo', 'manifest', 'nextPhases'],
    ],
    [
      InstallationSchemaValidationEvent,
      '@module-installer/EVENTS/SCHEMA_VALIDATION',
      {
        moduleName: 'dummy-module',
        currentPhase: 'procedures',
        nextPhases: ['registration'],
        manifest: { type: 'module', dependencies: [] },
        extendedPropertiesSchemas: {},
        env: 'test',
      },
      ['extendedPropertiesSchemas'],
      ['nextPhases', 'manifest', 'extendedPropertiesSchemas'],
    ],
    [
      ModuleUninstalledEvent,
      '@module-installer/EVENTS/UNINSTALLED',
      { moduleName: 'dummy-module', env: 'test' },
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

  describe('InstallationSchemaValidationEvent', () => {
    describe('#setExtendedPropertiesSchema', () => {
      it('should replace the schemas of the extended properties, as setExtendedPropertiesSchemas does', () => {
        const schemas = { copyFiles: {} };
        const event = new InstallationSchemaValidationEvent({
          moduleName: 'dummy-module',
          currentPhase: 'procedures',
          nextPhases: [],
          manifest: { type: 'module', dependencies: [] },
          extendedPropertiesSchemas: {},
          env: 'test',
        });

        expect(event.setExtendedPropertiesSchema(schemas)).toBe(event);
        expect(event.getExtendedPropertiesSchemas()).toBe(schemas);
      });
    });
  });
});
