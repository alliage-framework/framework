import os from 'os';
import path from 'path';
import { promises as fs } from 'fs';
import { describe, it, expect, beforeEach, afterEach, vi, MockInstance } from 'vitest';

import { EventManager, InitEvent } from '@alliage/lifecycle';
import { ServiceContainer } from '@alliage/di';
import { Arguments, INITIALIZATION_CONTEXT } from '@alliage/framework';

import ConfigurationLoaderModule from '..';
import {
  ConfigPreLoadEvent,
  ConfigLoadEvent,
  ConfigPostLoadEvent,
  ConfigPreFileLoadEvent,
  ConfigPreFileParseEvent,
  ConfigPostFileParseEvent,
  ConfigPostFileLoadEvent,
  ConfigPostEnvVariableInjectionEvent,
} from '../events';
import { loadConfig } from '../helpers';
import { ConfigCompiler } from '../compiler';

const fakeConfigFile = `
configuration:
  property1: "$(DUMMY_INTEGER:number?42)"
  property2:
    list:
      - value1
      - value2
      - "$(DUMMY_STRING:string?test_string)"
  property3:
    foo: bar
    property4:
      property5: "$(DUMMY_ARRAY:array?one,two,three)"
`;

describe('configuration-loader', () => {
  describe('ConfigurationLoaderModule', () => {
    const module = new ConfigurationLoaderModule();
    const eventManager = new EventManager();
    const serviceContainer = new ServiceContainer();
    const initEvent = new InitEvent({
      serviceContainer,
      context: INITIALIZATION_CONTEXT.RUN,
      arguments: Arguments.create(),
      env: 'test',
    });

    serviceContainer.addService('event_manager', eventManager);
    module.provides.forEach((provided) => serviceContainer.register(provided));

    const fakeValidator = (_configPath: string, config: unknown) => config;
    eventManager.on(ConfigLoadEvent, loadConfig('fileName', fakeValidator));

    const emitMock = vi.spyOn(eventManager, 'emit');

    describe('#provides', () => {
      it('should provide the configuration compiler', () => {
        expect(module.provides).toEqual([
          { kind: 'service', name: 'config_compiler', ctor: ConfigCompiler, dependencies: [] },
        ]);
      });
    });

    describe('#getEventHandlers', () => {
      it('should listen to @lifecycle/INIT_EVENTS/INIT events', () => {
        expect(module.getEventHandlers()).toEqual([{ type: '@lifecycle/INIT_EVENTS/INIT', listener: module.handleInit }]);
      });
    });

    describe('#handleInit', () => {
      let statMock: MockInstance;

      beforeEach(() => {
        statMock = vi.spyOn(fs, 'stat');
        vi.spyOn(fs, 'readFile').mockResolvedValue(fakeConfigFile);
      });

      afterEach(() => {
        vi.restoreAllMocks();
      });

      it('should load the configuration files in the service container and trigger all the events', async () => {
        statMock.mockReturnValue(true);
        await module.handleInit(initEvent);

        // Checks events order
        expect(emitMock.mock.calls).toEqual([
          [expect.any(ConfigPreLoadEvent)],
          [expect.any(ConfigLoadEvent)],
          [expect.any(ConfigPreFileLoadEvent)],
          [expect.any(ConfigPreFileParseEvent)],
          [expect.any(ConfigPostFileParseEvent)],
          [expect.any(ConfigPostEnvVariableInjectionEvent)],
          [expect.any(ConfigPostFileLoadEvent)],
          [expect.any(ConfigPostLoadEvent)],
        ]);

        const preLoadEvent: ConfigPreLoadEvent = emitMock.mock.calls[0][0];
        expect(preLoadEvent.getConfigPath()).toMatch(/\/config$/);
        expect(preLoadEvent.getCompiledConfigPath()).toEqual(path.resolve('dist/config'));
        expect(preLoadEvent.getConfigs()).toEqual([]);

        const loadEvent: ConfigLoadEvent = emitMock.mock.calls[1][0];
        expect(loadEvent.getConfigs()).toEqual([
          { fileName: 'fileName', validator: fakeValidator },
        ]);

        // Check events contents
        const preFileLoadEvent: ConfigPreFileLoadEvent = emitMock.mock.calls[2][0];
        expect(preFileLoadEvent.getFileName()).toEqual('fileName');
        expect(preFileLoadEvent.getFilePath()).toMatch(/\/config\/fileName\.yaml$/);
        expect(preFileLoadEvent.getConfigPath()).toMatch(/\/config$/);

        const preFileParseEvent: ConfigPreFileParseEvent = emitMock.mock.calls[3][0];
        expect(preFileParseEvent.getFileName()).toEqual('fileName');
        expect(preFileParseEvent.getFilePath()).toMatch(/\/config\/fileName\.yaml$/);
        expect(preFileParseEvent.getContent()).toEqual(fakeConfigFile);

        const postFileParseEvent: ConfigPostFileParseEvent = emitMock.mock.calls[4][0];
        expect(postFileParseEvent.getFileName()).toEqual('fileName');
        expect(postFileParseEvent.getFilePath()).toMatch(/\/config\/fileName\.yaml$/);
        expect(postFileParseEvent.getConfig()).toEqual({
          configuration: {
            property1: '$(DUMMY_INTEGER:number?42)',
            property2: {
              list: ['value1', 'value2', '$(DUMMY_STRING:string?test_string)'],
            },
            property3: {
              foo: 'bar',
              property4: {
                property5: '$(DUMMY_ARRAY:array?one,two,three)',
              },
            },
          },
        });

        const postEnvVariableInjectionEvent: ConfigPostEnvVariableInjectionEvent =
          emitMock.mock.calls[5][0];
        expect(postEnvVariableInjectionEvent.getFileName()).toEqual('fileName');
        expect(postEnvVariableInjectionEvent.getFilePath()).toMatch(/\/config\/fileName\.yaml$/);
        expect(postEnvVariableInjectionEvent.getConfig()).toEqual({
          configuration: {
            property1: 42,
            property2: {
              list: ['value1', 'value2', 'test_string'],
            },
            property3: {
              foo: 'bar',
              property4: {
                property5: ['one', 'two', 'three'],
              },
            },
          },
        });

        const postFileLoadEvent: ConfigPostFileLoadEvent = emitMock.mock.calls[6][0];
        expect(postFileLoadEvent.getFileName()).toEqual('fileName');
        expect(postFileLoadEvent.getFilePath()).toMatch(/\/config\/fileName\.yaml$/);

        const postLoadEvent: ConfigPostLoadEvent = emitMock.mock.calls[7][0];
        expect(postLoadEvent.getConfigs()).toEqual([
          { fileName: 'fileName', validator: fakeValidator },
        ]);

        // Checks that config are added to the service container
        expect(serviceContainer.getParameter('fileName')).toEqual({
          configuration: {
            property1: 42,
            property2: {
              list: ['value1', 'value2', 'test_string'],
            },
            property3: {
              foo: 'bar',
              property4: {
                property5: ['one', 'two', 'three'],
              },
            },
          },
        });
      });

      describe('with compiled configuration files', () => {
        // Each load has its own container, as each is a process of its own
        const init = async (env: string) => {
          const container = new ServiceContainer();
          container.addService('event_manager', eventManager);
          module.provides.forEach((provided) => container.register(provided));
          await module.handleInit(
            new InitEvent({
              serviceContainer: container,
              context: INITIALIZATION_CONTEXT.RUN,
              arguments: Arguments.create(),
              env,
            }),
          );
          return container;
        };
        // The spy of the tests above was restored with the others
        let emit: MockInstance<EventManager['emit']>;
        const emittedEvents = () => emit.mock.calls.map(([event]) => event.constructor);
        let compiledConfigPath: string;
        let unsubscribe: () => void;

        // The compiled files are what a first load, from the YAML files, registered
        beforeEach(async () => {
          compiledConfigPath = await fs.mkdtemp(path.join(os.tmpdir(), 'alliage-config-loader-'));
          unsubscribe = eventManager.on(ConfigPreLoadEvent, (event) => {
            event.setCompiledConfigPath(compiledConfigPath);
          });
          statMock.mockReturnValue(true);
          const compiler = (await init('development')).getInstanceOf(ConfigCompiler);
          expect(compiler.outputPath).toEqual(compiledConfigPath);
          await compiler.compile();
          emit = vi.spyOn(eventManager, 'emit');
        });

        afterEach(async () => {
          unsubscribe();
          await fs.rm(compiledConfigPath, { recursive: true });
        });

        it('should compile to the path set on the pre-load event', async () => {
          expect(await fs.readdir(compiledConfigPath)).toEqual(['fileName.mjs']);
        });

        it('should read the compiled version outside of the development environment', async () => {
          // Read at startup, even though the file was compiled before
          process.env.DUMMY_INTEGER = '1337';
          // Would fail if the YAML file was read
          statMock.mockRejectedValue(new Error());

          const container = await init('production');
          delete process.env.DUMMY_INTEGER;

          // Nothing is parsed: what the listeners of these events did is in the compiled file
          expect(emittedEvents()).toEqual([
            ConfigPreLoadEvent,
            ConfigLoadEvent,
            ConfigPreFileLoadEvent,
            ConfigPostEnvVariableInjectionEvent,
            ConfigPostFileLoadEvent,
            ConfigPostLoadEvent,
          ]);

          const preFileLoadEvent: ConfigPreFileLoadEvent = emit.mock.calls[2][0] as ConfigPreFileLoadEvent;
          expect(preFileLoadEvent.getConfigPath()).toEqual(compiledConfigPath);
          expect(preFileLoadEvent.getFilePath()).toEqual(`${compiledConfigPath}/fileName.mjs`);

          const postFileLoadEvent: ConfigPostFileLoadEvent = emit.mock.calls[4][0] as ConfigPostFileLoadEvent;
          expect(postFileLoadEvent.getFilePath()).toEqual(`${compiledConfigPath}/fileName.mjs`);

          expect(container.getParameter('fileName')).toEqual({
            configuration: {
              property1: 1337,
              property2: {
                list: ['value1', 'value2', 'test_string'],
              },
              property3: {
                foo: 'bar',
                property4: {
                  property5: ['one', 'two', 'three'],
                },
              },
            },
          });
        });

        it('should validate what the compiled version holds', async () => {
          const validator = vi.fn((_configPath: string, _config: unknown) => ({ validated: true }));
          const unsubscribeConfig = eventManager.on(ConfigLoadEvent, (event) => {
            event.setConfigs([{ fileName: 'fileName', validator }]);
          });

          const container = await init('production');
          unsubscribeConfig();

          expect(validator).toHaveBeenCalledWith(
            `${compiledConfigPath}/fileName.mjs`,
            expect.objectContaining({ configuration: expect.objectContaining({ property1: 42 }) }),
          );
          expect(container.getParameter('fileName')).toEqual({ validated: true });
        });

        it('should read the file a listener of the pre-file-load event points to', async () => {
          await fs.writeFile(
            `${compiledConfigPath}/other.mjs`,
            'export default (env) => ({ other: env.number("DUMMY_INTEGER", "7") });\n',
          );
          const unsubscribeFile = eventManager.on(ConfigPreFileLoadEvent, (event) => {
            event.setFilePath(`${compiledConfigPath}/other.mjs`);
          });

          const container = await init('production');
          unsubscribeFile();

          expect(container.getParameter('fileName')).toEqual({ other: 7 });
        });

        it('should keep reading the YAML files in the development environment', async () => {
          await init('development');

          expect(emittedEvents()).toContain(ConfigPreFileParseEvent);
          const preFileLoadEvent: ConfigPreFileLoadEvent = emit.mock.calls[2][0] as ConfigPreFileLoadEvent;
          expect(preFileLoadEvent.getFilePath()).toMatch(/\/config\/fileName\.yaml$/);
        });

        it('should read the YAML file of a configuration that was not compiled', async () => {
          await fs.rm(`${compiledConfigPath}/fileName.mjs`);

          await init('production');

          expect(emittedEvents()).toContain(ConfigPreFileParseEvent);
          const preFileLoadEvent: ConfigPreFileLoadEvent = emit.mock.calls[2][0] as ConfigPreFileLoadEvent;
          expect(preFileLoadEvent.getConfigPath()).toMatch(/\/config$/);
          expect(preFileLoadEvent.getFilePath()).toMatch(/\/config\/fileName\.yaml$/);
        });
      });

      it('should throw an error if the configuration file does not exists', async () => {
        statMock.mockRejectedValue(new Error());

        let error: Error;
        try {
          await module.handleInit(initEvent);
        } catch (e) {
          error = e as Error;
        }

        expect(error!).toBeInstanceOf(Error);
        expect(error!.message).toMatch(
          /^Can't find the following configuration file: (.*)fileName\.yaml$/,
        );
      });
    });
  });
}); 