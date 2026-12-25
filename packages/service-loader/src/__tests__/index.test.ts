import { glob } from 'glob';
import * as path from 'path';
import { describe, it, expect, afterEach, vi, MockInstance } from 'vitest';

import { INITIALIZATION_CONTEXT, Arguments } from '@alliage/framework';

import { EventManager, InitEvent } from '@alliage/lifecycle';
import { ServiceContainer, service } from '@alliage/di';
import { LoggerFactory } from '@alliage/logger';

import ServiceLoaderModule from '..';
import { config, CONFIG_NAME, Config } from '../config';
import { Service } from '../decorators';
import {
  ServiceLoaderBeforeAllEvent,
  ServiceLoaderBeforeOneEvent,
  ServiceLoaderAfterOneEvent,
  ServiceLoaderAfterAllEvent,
} from '../events';

vi.mock('glob', () => ({ glob: vi.fn() }));

describe('service-loader', () => {
  describe('ServiceLoaderModule', () => {
    const module = new ServiceLoaderModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });
    });

    describe('#getEventHandlers', () => {
      it('should listen to @lifecycle/INIT_EVENTS/POST_INIT events', () => {
        expect(module.getEventHandlers()).toEqual([{ type: '@lifecycle/INIT_EVENTS/INIT', listener: module.handleInit }]);
      });
    });

    describe('#handleInit', () => {
      const eventManager = new EventManager();
      const serviceContainer = new ServiceContainer();

      const loggers = new LoggerFactory();
      const log = vi.spyOn(loggers, 'log');

      serviceContainer.addService('event_manager', eventManager);
      serviceContainer.addService('logger_factory', loggers);
      serviceContainer.setParameter(CONFIG_NAME, {
        basePath: 'src',
        paths: ['services/**'],
        exclude: ['**/__tests__/**'],
      });

      const globSpy = glob as unknown as MockInstance<typeof glob>;
      const registerServiceSpy = vi.spyOn(serviceContainer, 'registerService');

      const beforeAllHandler = vi.fn();
      const afterAllHandler = vi.fn();
      const beforeOneHandler = vi.fn();
      const afterOneHandler = vi.fn();

      eventManager.on(ServiceLoaderBeforeAllEvent, beforeAllHandler);
      eventManager.on(ServiceLoaderAfterAllEvent, afterAllHandler);
      eventManager.on(ServiceLoaderBeforeOneEvent, beforeOneHandler);
      eventManager.on(ServiceLoaderAfterOneEvent, afterOneHandler);

      afterEach(() => {
        vi.clearAllMocks();
        vi.resetModules();
      });

      const initEvent = new InitEvent({
        env: 'test',
        context: INITIALIZATION_CONTEXT.RUN,
        serviceContainer,
        arguments: Arguments.create(),
      });

      it('should load all the services according to the configuration', async () => {
        globSpy.mockResolvedValueOnce(['/path/to/src/services/dummy-service']);

        @Service('dummy_service', [service('other_service')])
        class DummyService {}

        class OverridenDummyService {}

        vi.doMock('/path/to/src/services/dummy-service', () => ({ default: DummyService }));

        beforeAllHandler.mockImplementationOnce((event: ServiceLoaderBeforeAllEvent) => {
          expect(event.getBasePath()).toEqual('src');
          expect(event.getPaths()).toEqual(['services/**']);
          expect(event.getExclude()).toEqual(['**/__tests__/**']);

          event.setPaths(['overriden/services/**']);
          event.setExclude(['overriden/**/__tests__/**']);
        });

        beforeOneHandler.mockImplementationOnce((event: ServiceLoaderBeforeOneEvent) => {
          expect(event.getConstructor()).toEqual(DummyService);
          expect(event.getName()).toEqual('dummy_service');
          expect(event.getModulePath()).toEqual('/path/to/src/services/dummy-service');
          expect(event.getDependencies()).toEqual([service('other_service')]);

          event.setConstructor(OverridenDummyService);
          event.setDependencies([service('overriden_other_service')]);
        });

        afterOneHandler.mockImplementationOnce((event: ServiceLoaderAfterOneEvent) => {
          expect(event.getConstructor()).toEqual(OverridenDummyService);
          expect(event.getName()).toEqual('dummy_service');
          expect(event.getModulePath()).toEqual('/path/to/src/services/dummy-service');
          expect(event.getDependencies()).toEqual([service('overriden_other_service')]);
        });

        afterAllHandler.mockImplementationOnce((event: ServiceLoaderAfterAllEvent) => {
          expect(event.getBasePath()).toEqual('src');
          expect(event.getPaths()).toEqual(['overriden/services/**']);
          expect(event.getExclude()).toEqual(['overriden/**/__tests__/**']);
        });

        await module.handleInit(initEvent);

        expect(registerServiceSpy).toHaveBeenCalledTimes(1);
        expect(registerServiceSpy).toHaveBeenCalledWith('dummy_service', OverridenDummyService, [
          service('overriden_other_service'),
        ]);

        expect(globSpy).toHaveBeenCalledTimes(1);
        expect(globSpy).toHaveBeenCalledWith(
          'overriden/services/**',
          {
            cwd: path.resolve('src'),
            absolute: true,
            nodir: true,
            ignore: ['overriden/**/__tests__/**'],
          }
        );

        expect(beforeAllHandler).toHaveBeenCalledTimes(1);
        expect(beforeOneHandler).toHaveBeenCalledTimes(1);
        expect(afterOneHandler).toHaveBeenCalledTimes(1);
        expect(afterAllHandler).toHaveBeenCalledTimes(1);

        expect(log.mock.calls).toEqual([
          [
            'debug',
            'service-loader',
            'Service registered',
            undefined,
            { name: 'dummy_service', file: '/path/to/src/services/dummy-service' },
          ],
          ['info', 'service-loader', 'Services loaded', undefined, { files: 1, services: 1 }],
        ]);
      });

      it('should tell what it loaded as a detail during an installation', async () => {
        globSpy.mockResolvedValueOnce([]);

        await module.handleInit(
          new InitEvent({
            env: 'test',
            context: INITIALIZATION_CONTEXT.INSTALL,
            serviceContainer,
            arguments: Arguments.create(),
          }),
        );

        expect(log.mock.calls).toEqual([
          ['debug', 'service-loader', 'Services loaded', undefined, { files: 0, services: 0 }],
        ]);
      });

      it('should throw an error if the glob fails', async () => {
        const error = new Error();
        globSpy.mockRejectedValueOnce(error);

        let thrownError: Error;
        try {
          await module.handleInit(initEvent);
        } catch (e) {
          thrownError = e;
        }

        expect(thrownError!).toBe(error);
      });

      it('should not load the service if it does not use the @Service decorator', async () => {
        globSpy.mockResolvedValueOnce(['/path/to/src/services/dummy-service']);

        class DummyService {}

        vi.doMock('/path/to/src/services/dummy-service', () => ({ default: DummyService }));

        await module.handleInit(initEvent);

        expect(registerServiceSpy).not.toHaveBeenCalled();

        expect(beforeAllHandler).toHaveBeenCalledTimes(1);
        expect(beforeOneHandler).not.toHaveBeenCalled();
        expect(afterOneHandler).not.toHaveBeenCalled();
        expect(afterAllHandler).toHaveBeenCalledTimes(1);

        expect(log.mock.calls).toEqual([
          [
            'debug',
            'service-loader',
            'File without a service skipped',
            undefined,
            { file: '/path/to/src/services/dummy-service' },
          ],
          ['info', 'service-loader', 'Services loaded', undefined, { files: 1, services: 0 }],
        ]);
      });

      it('should not load the service if it does export a default module', async () => {
        globSpy.mockResolvedValueOnce(['/path/to/src/services/dummy-service']);

        vi.doMock('/path/to/src/services/dummy-service', () => ({ default: undefined }));

        await module.handleInit(initEvent);

        expect(registerServiceSpy).not.toHaveBeenCalled();

        expect(beforeAllHandler).toHaveBeenCalledTimes(1);
        expect(beforeOneHandler).not.toHaveBeenCalled();
        expect(afterOneHandler).not.toHaveBeenCalled();
        expect(afterAllHandler).toHaveBeenCalledTimes(1);
      });

      it('should use a empty array as default value for the "exclude" parameter', async () => {
        globSpy.mockResolvedValueOnce(['/path/to/src/services/dummy-service']);
        serviceContainer.getParameter<Config>(CONFIG_NAME).exclude = undefined;

        @Service('other_dummy_service', [service('other_service')])
        class DummyService {}

        vi.doMock('/path/to/src/services/dummy-service', () => ({ default: DummyService }));

        await module.handleInit(initEvent);

        expect(registerServiceSpy).toHaveBeenCalledTimes(1);
        expect(registerServiceSpy).toHaveBeenCalledWith('other_dummy_service', DummyService, [
          service('other_service'),
        ]);

        expect(globSpy).toHaveBeenCalledTimes(1);
        expect(globSpy).toHaveBeenCalledWith(
          'services/**',
          {
            cwd: path.resolve('src'),
            absolute: true,
            nodir: true,
            ignore: [],
          }
        );

        expect(beforeAllHandler).toHaveBeenCalledTimes(1);
        expect(beforeOneHandler).toHaveBeenCalledTimes(1);
        expect(afterOneHandler).toHaveBeenCalledTimes(1);
        expect(afterAllHandler).toHaveBeenCalledTimes(1);
      });
    });
  });
}); 