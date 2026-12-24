import { promises as fs } from 'fs';
import { describe, it, expect, beforeEach, afterEach, vi, MockInstance } from 'vitest';

import { EventManager, INIT_EVENTS, LifeCycleInitEvent } from '@alliage/lifecycle';
import { ServiceContainer } from '@alliage/di';
import { Arguments, INITIALIZATION_CONTEXT } from '@alliage/framework';

import ConfigurationLoaderModule from '..';
import {
  CONFIG_EVENTS,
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
    const initEvent = new LifeCycleInitEvent(INIT_EVENTS.INIT, {
      serviceContainer,
      context: INITIALIZATION_CONTEXT.RUN,
      args: Arguments.create(),
      env: 'test',
    });

    serviceContainer.addService('event_manager', eventManager);

    const fakeValidator = (_configPath: string, config: unknown) => config;
    eventManager.on(CONFIG_EVENTS.LOAD, loadConfig('fileName', fakeValidator));

    const emitMock = vi.spyOn(eventManager, 'emit');

    describe('#getEventHandlers', () => {
      it('should listen to INIT_EVENTS.INIT events', () => {
        expect(module.getEventHandlers()).toEqual([{ type: INIT_EVENTS.INIT, listener: module.handleInit }]);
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