import { describe, it, expect } from 'vitest';

import {
  ConfigPreLoadEvent,
  ConfigLoadEvent,
  ConfigPreFileLoadEvent,
  ConfigPreFileParseEvent,
  ConfigPostFileParseEvent,
  ConfigPostEnvVariableInjectionEvent,
  ConfigPostFileLoadEvent,
  ConfigPostLoadEvent,
} from '../events';

describe('config-loader/events', () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      ConfigPreLoadEvent,
      '@configuration-loader/CONFIG_EVENTS/PRE_LOAD',
      { configPath: '/config', compiledConfigPath: '/dist/config', configs: [] },
      ['configPath', 'compiledConfigPath', 'configs'],
      ['configs'],
    ],
    [
      ConfigLoadEvent,
      '@configuration-loader/CONFIG_EVENTS/LOAD',
      { configs: [] },
      ['configs'],
      ['configs'],
    ],
    [
      ConfigPreFileLoadEvent,
      '@configuration-loader/CONFIG_EVENTS/PRE_FILE_LOAD',
      { configPath: '/config', fileName: 'app', filePath: '/config/app.yaml' },
      ['filePath'],
      [],
    ],
    [
      ConfigPreFileParseEvent,
      '@configuration-loader/CONFIG_EVENTS/PRE_FILE_PARSE',
      { fileName: 'app', filePath: '/config/app.yaml', content: 'foo: bar' },
      ['content'],
      [],
    ],
    [
      ConfigPostFileParseEvent,
      '@configuration-loader/CONFIG_EVENTS/POST_FILE_PARSE',
      { fileName: 'app', filePath: '/config/app.yaml', config: { foo: 'bar' } },
      ['config'],
      [],
    ],
    [
      ConfigPostEnvVariableInjectionEvent,
      '@configuration-loader/CONFIG_EVENTS/POST_ENV_VARIABLE_INJECTION',
      { fileName: 'app', filePath: '/config/app.yaml', config: { foo: 'bar' } },
      ['config'],
      [],
    ],
    [
      ConfigPostFileLoadEvent,
      '@configuration-loader/CONFIG_EVENTS/POST_FILE_LOAD',
      { fileName: 'app', filePath: '/config/app.yaml' },
      [],
      [],
    ],
    [
      ConfigPostLoadEvent,
      '@configuration-loader/CONFIG_EVENTS/POST_LOAD',
      { configs: [] },
      [],
      ['configs'],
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

  describe('ConfigLoadEvent', () => {
    describe('#addConfig', () => {
      it('should add a configuration to the ones to load', () => {
        const first = { fileName: 'first', validator: () => {} };
        const second = { fileName: 'second', validator: () => {} };
        const event = new ConfigLoadEvent({ configs: [first] });

        expect(event.addConfig(second)).toBe(event);
        expect(event.getConfigs()).toEqual([first, second]);
      });
    });
  });
});
