import {
  createEnvVariableReaders,
  injectEnvVariables,
  WrongEnvVariableTypeError,
  EnvVariableSyntaxError,
  UnprocessableEnvVariableError,
} from '../helpers';
import { z } from 'zod';

import { loadConfig, defineConfig, ConfigurationSchemaValidationError } from '..';
import { ConfigLoadEvent } from '../events';
import { describe, it, expect, beforeAll } from 'vitest';

describe('configuration-loader/helpers', () => {
  describe('#injectEnvVariables', () => {
    beforeAll(() => {
      Object.assign(process.env, {
        DUMMY_NUMBER: '42.42',
        DUMMY_ARRAY: 'one, two,three, four ',
        DUMMY_STRING: 'this is a string',
        DUMMY_JSON: '{"foo": ["bar", 42, true]}',
        DUMMY_BOOL_1: 'true',
        DUMMY_BOOL_2: 'something',
        DUMMY_BOOL_3: '1',
        DUMMY_BOOL_4: '0',
        DUMMY_BOOL_5: '',
      });
    });

    it('should inject environment variables of any type in the object', () => {
      expect(
        injectEnvVariables('/conf/file/path', {
          level1: {
            dummyInteger: '$(DUMMY_NUMBER:number)',
            number: 42,
            level2: {
              dummyArray: ['$(DUMMY_ARRAY:array)', 42, 'test'],
              array: [1, 2, 3],
              level3: {
                dummyString: '$(DUMMY_STRING:string)',
                level3: {
                  dummyJson: '$(DUMMY_JSON:json)',
                  level4: {
                    dummyBool1: '$(DUMMY_BOOL_1:boolean)',
                    dummyBool2: '$(DUMMY_BOOL_2:boolean)',
                    dummyBool3: '$(DUMMY_BOOL_3:boolean)',
                    dummyBool4: '$(DUMMY_BOOL_4:boolean)',
                    dummyBool5: '$(DUMMY_BOOL_5:boolean)',
                    dummyBool6: '$(DUMMY_BOOL_6:boolean)',
                  },
                },
              },
            },
          },
        }),
      ).toEqual({
        level1: {
          dummyInteger: 42.42,
          number: 42,
          level2: {
            dummyArray: [['one', 'two', 'three', 'four'], 42, 'test'],
            array: [1, 2, 3],
            level3: {
              dummyString: 'this is a string',
              level3: {
                dummyJson: { foo: ['bar', 42, true] },
                level4: {
                  dummyBool1: true,
                  dummyBool2: true,
                  dummyBool3: true,
                  dummyBool4: false,
                  dummyBool5: false,
                  // Not set: left to the validation of the configuration
                  dummyBool6: undefined,
                },
              },
            },
          },
        },
      });
    });

    it('should handle default values', () => {
      expect(
        injectEnvVariables('/conf/file/path', {
          unknownNumber: '$(UNKNOWN_NUMBER:number?3.14)',
          unknownArray: '$(UNKNOWN_ARRAY:array?"test",%A%, ? ?? )',
          unknownString: '$(UNKNOWN_STRING:string? this % might ;? be a ** string ?!)',
          unknownJson: '$(UNKNOWN_JSON:json?{"foo": ["%?", "?%"]})',
        }),
      ).toEqual({
        unknownNumber: 3.14,
        unknownArray: ['"test"', '%A%', '? ??'],
        unknownString: ' this % might ;? be a ** string ?!',
        unknownJson: { foo: ['%?', '?%'] },
      });
    });

    it('should consider an env variable a string if not type is provided', () => {
      expect(
        injectEnvVariables('/conf/file/path', {
          unknownNumber: '$(UNKNOWN_NUMBER?3.14)',
          unknownArray: '$(UNKNOWN_ARRAY?"test",%A%, ? ?? )',
          unknownString: '$(UNKNOWN_STRING? this % might ;? be a ** string ?!)',
          unknownJson: '$(UNKNOWN_JSON?{"foo": ["%?", "?%"]})',
        }),
      ).toEqual({
        unknownNumber: '3.14',
        unknownArray: '"test",%A%, ? ?? ',
        unknownString: ' this % might ;? be a ** string ?!',
        unknownJson: '{"foo": ["%?", "?%"]}',
      });
    });

    it('should raise an error if an env variable is malformatted', () => {
      let error;

      try {
        injectEnvVariables('/conf/file/path', {
          level1: { level2: { level3: { dummyNumber: '$(987SDF9à!èç!)' } } },
        });
      } catch (e) {
        error = e;
      }

      expect(error).toBeInstanceOf(EnvVariableSyntaxError);
      expect(error.message).toEqual(
        "Failed to parse env variable at 'level1.level2.level3.dummyNumber' in '/conf/file/path'",
      );
    });

    it('should raise an error if the value type is not handled', () => {
      let error;

      try {
        injectEnvVariables('/conf/file/path', {
          level1: { level2: { level3: { dummyNumber: '$(DUMMY_NUMBER:unknowntype?42.42)' } } },
        });
      } catch (e) {
        error = e;
      }

      expect(error).toBeInstanceOf(WrongEnvVariableTypeError);
      expect(error.message).toEqual(
        "Wrong 'unknowntype' env variable type at 'level1.level2.level3.dummyNumber' in '/conf/file/path'",
      );
    });

    it('should raise an error if the type processor fails', () => {
      let error;

      try {
        injectEnvVariables('/conf/file/path', {
          level1: { level2: { level3: { dummyNumber: '$(UNKNOWN_JSON:json?...)' } } },
        });
      } catch (e) {
        error = e;
      }

      expect(error).toBeInstanceOf(UnprocessableEnvVariableError);
      expect(error.message).toEqual(
        "Failed to process env variable at 'level1.level2.level3.dummyNumber' in '/conf/file/path':\nUnexpected token '.', \"...\" is not valid JSON",
      );
    });
  });

  describe('#createEnvVariableReaders', () => {
    const env = createEnvVariableReaders('/dist/config/file.mjs');

    beforeAll(() => {
      Object.assign(process.env, {
        READER_NUMBER: '42.42',
        READER_ARRAY: 'one, two',
        READER_STRING: 'this is a string',
        READER_JSON: '{"foo": true}',
        READER_BOOL: '0',
      });
    });

    it('should have a reader per type, reading the variable as the placeholder would', () => {
      expect(Object.keys(env)).toEqual(['number', 'boolean', 'string', 'array', 'json']);
      expect(env.number('READER_NUMBER')).toEqual(42.42);
      expect(env.array('READER_ARRAY')).toEqual(['one', 'two']);
      expect(env.string('READER_STRING')).toEqual('this is a string');
      expect(env.json('READER_JSON')).toEqual({ foo: true });
      expect(env.boolean('READER_BOOL')).toBe(false);
    });

    it('should use the default value of a variable that is not set', () => {
      expect(env.number('READER_UNKNOWN', '8080')).toEqual(8080);
      expect(env.number('READER_NUMBER', '8080')).toEqual(42.42);
      expect(env.string('READER_UNKNOWN')).toBeUndefined();
      expect(env.boolean('READER_UNKNOWN')).toBeUndefined();
    });

    it('should raise an error naming the variable and the file if the type processor fails', () => {
      expect(() => env.json('READER_UNKNOWN', '...')).toThrow(
        new UnprocessableEnvVariableError(
          "Failed to process env variable 'READER_UNKNOWN' in '/dist/config/file.mjs':\nUnexpected token '.', \"...\" is not valid JSON",
        ),
      );
    });
  });

  describe('#defineConfig', () => {
    const definition = defineConfig('dummyFileName', z.strictObject({ port: z.number() }));

    it('should describe the configuration and validate it with the schema', () => {
      expect(definition).toEqual({
        kind: 'config',
        name: 'dummyFileName',
        schema: expect.any(z.ZodType),
        validator: expect.any(Function),
        eventHandlers: [{ type: '@configuration-loader/CONFIG_EVENTS/LOAD', listener: expect.any(Function) }],
      });
      expect(definition.validator('/conf/file/path', { port: 80 })).toEqual({ port: 80 });
      expect(() => definition.validator('/conf/file/path', { port: '80' })).toThrow(
        ConfigurationSchemaValidationError,
      );
    });

    it('should carry the binding of the ConfigLoadEvent handler that loads it', () => {
      const event = new ConfigLoadEvent({ configs: [] });

      definition.eventHandlers[0].listener(event);

      expect(event.getConfigs()).toEqual([
        { fileName: 'dummyFileName', validator: definition.validator },
      ]);
    });
  });

  describe('#loadConfig', () => {
    it('should create a ConfigLoadEvent handler adding the configuration of a definition', () => {
      const definition = defineConfig('dummyFileName', z.strictObject({}));
      const event = new ConfigLoadEvent({ configs: [] });

      loadConfig(definition)(event);

      expect(event.getConfigs()).toEqual([
        { fileName: 'dummyFileName', validator: definition.validator },
      ]);
    });

    it('should create a ConfigLoadEvent handler adding a new configuration', () => {
      const dummyValidator = () => {};
      const eventHandler = loadConfig('dummyFileName', dummyValidator);
      const event = new ConfigLoadEvent({ configs: [] });

      eventHandler(event);

      expect(event.getConfigs()).toEqual([
        { fileName: 'dummyFileName', validator: dummyValidator },
      ]);
    });
  });
}); 