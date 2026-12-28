import { glob } from 'glob';
import os from 'os';
import * as path from 'path';
import { promises as fs } from 'fs';
import { describe, it, expect, beforeEach, afterEach, vi, MockInstance } from 'vitest';

import { INITIALIZATION_CONTEXT, Arguments } from '@alliage/framework';

import { AbstractTask } from '@alliage/builder';
import { EventManager, InitEvent, PreInitEvent } from '@alliage/lifecycle';
import { ServiceContainer, service } from '@alliage/di';
import { LoggerFactory } from '@alliage/logger';

import ServiceLoaderModule from '..';
import { config, CONFIG_NAME, Config } from '../config';
import { ServiceCompiler } from '../compiler';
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

      it('should provide the compiler of the list of services', () => {
        expect(module.provides).toContainEqual({
          kind: 'service',
          name: 'service_compiler',
          ctor: ServiceCompiler,
          dependencies: [],
        });
      });
    });

    describe('#getEventHandlers', () => {
      it('should listen to the PRE_INIT and INIT events', () => {
        expect(module.getEventHandlers()).toEqual([
          { type: '@lifecycle/INIT_EVENTS/PRE_INIT', listener: module.handlePreInit },
          { type: '@lifecycle/INIT_EVENTS/INIT', listener: module.handleInit },
        ]);
      });
    });

    describe('#handlePreInit', () => {
      const preInit = async (context: INITIALIZATION_CONTEXT) => {
        const container = new ServiceContainer();
        container.registerService('service_compiler', ServiceCompiler);
        await module.handlePreInit(
          new PreInitEvent({
            env: 'development',
            context,
            serviceContainer: container,
            arguments: Arguments.create(),
          }),
        );
        return container;
      };

      afterEach(() => {
        vi.doUnmock('../task');
        vi.resetModules();
      });

      it('should register the task compiling the list of services when a build starts', async () => {
        const container = await preInit(INITIALIZATION_CONTEXT.BUILD);

        // A task of the builder, found like the others
        const [task] = container.getAllInstancesOf(AbstractTask);
        expect(container.getService('services_task')).toBe(task);
        expect(task.getName()).toEqual('services');

        const compile = vi
          .spyOn(container.getInstanceOf(ServiceCompiler), 'compile')
          .mockResolvedValue('dist/alliage-services.mjs');
        await task.run({ basePath: 'dist' });
        expect(compile).toHaveBeenCalledWith('dist');
      });

      it('should not import the builder outside of a build', async () => {
        const factory = vi.fn(() => ({}));
        vi.doMock('../task', factory);

        const container = await preInit(INITIALIZATION_CONTEXT.RUN);
        await preInit(INITIALIZATION_CONTEXT.INSTALL);

        expect(factory).not.toHaveBeenCalled();
        expect(container.getAllInstancesOf(AbstractTask)).toEqual([]);
      });

      // What importing the task gives when the import itself fails
      const failingImport = (error: Error) =>
        vi.doMock('../task', () => ({
          get ServicesTask() {
            throw error;
          },
        }));

      it('should register nothing when the builder is not installed', async () => {
        failingImport(
          Object.assign(new Error("Cannot find package '@alliage/builder' imported from /app/task.js"), {
            code: 'ERR_MODULE_NOT_FOUND',
          }),
        );

        const container = await preInit(INITIALIZATION_CONTEXT.BUILD);

        expect(container.getAllInstancesOf(AbstractTask)).toEqual([]);
      });

      it('should fail when the task cannot be imported for another reason', async () => {
        failingImport(
          Object.assign(new Error("Cannot find package 'zod' imported from /app/task.js"), {
            code: 'ERR_MODULE_NOT_FOUND',
          }),
        );
        await expect(preInit(INITIALIZATION_CONTEXT.BUILD)).rejects.toThrow("Cannot find package 'zod'");

        vi.resetModules();
        failingImport(new SyntaxError('@alliage/builder does not provide an export named AbstractTask'));
        await expect(preInit(INITIALIZATION_CONTEXT.BUILD)).rejects.toThrow('does not provide');
      });
    });

    describe('#handleInit', () => {
      const eventManager = new EventManager();
      const serviceContainer = new ServiceContainer();

      const loggers = new LoggerFactory();
      const log = vi.spyOn(loggers, 'log');

      serviceContainer.addService('event_manager', eventManager);
      serviceContainer.addService('logger_factory', loggers);
      serviceContainer.registerService('service_compiler', ServiceCompiler);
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
            ignore: ['overriden/**/__tests__/**', 'alliage-services.*'],
          }
        );

        // What was searched for is what a build would compile
        const compiler = serviceContainer.getInstanceOf(ServiceCompiler);
        expect(compiler.paths).toEqual(['overriden/services/**']);
        expect(compiler.exclude).toEqual(['overriden/**/__tests__/**']);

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
            ignore: ['alliage-services.*'],
          }
        );

        expect(beforeAllHandler).toHaveBeenCalledTimes(1);
        expect(beforeOneHandler).toHaveBeenCalledTimes(1);
        expect(afterOneHandler).toHaveBeenCalledTimes(1);
        expect(afterAllHandler).toHaveBeenCalledTimes(1);
      });

      describe('with a compiled list of services', () => {
        const SERVICE = (name: string) =>
          `export default class { static ['@service-loader/decorators/SERVICE'] = { name: '${name}', dependencies: [] }; }\n`;
        let basePath: string;

        // Each load has its own container, as each is a process of its own
        const init = async (env: string) => {
          const container = new ServiceContainer();
          container.addService('event_manager', eventManager);
          container.addService('logger_factory', loggers);
          container.registerService('service_compiler', ServiceCompiler);
          container.setParameter(CONFIG_NAME, { basePath, paths: ['services/**'] });
          await module.handleInit(
            new InitEvent({
              env,
              context: INITIALIZATION_CONTEXT.RUN,
              serviceContainer: container,
              arguments: Arguments.create(),
            }),
          );
          return container;
        };

        // What a build leaves: the services, and the file importing those it found
        beforeEach(async () => {
          basePath = await fs.mkdtemp(path.join(os.tmpdir(), 'alliage-service-loader-'));
          await fs.mkdir(`${basePath}/services`);
          await fs.writeFile(`${basePath}/services/alpha.mjs`, SERVICE('alpha'));
          await fs.writeFile(`${basePath}/services/helpers.mjs`, 'export const helper = true;\n');
          await fs.writeFile(
            `${basePath}/alliage-services.mjs`,
            [
              'import * as file0 from "./services/alpha.mjs";',
              'import * as file1 from "./services/helpers.mjs";',
              'export default [["services/alpha.mjs", file0], ["services/helpers.mjs", file1]];',
            ].join('\n'),
          );
        });

        afterEach(async () => {
          await fs.rm(basePath, { recursive: true });
        });

        it('should read the compiled list outside of the development environment', async () => {
          const container = await init('production');

          // Nothing is searched for: a file written since is not found
          expect(globSpy).not.toHaveBeenCalled();
          expect(container.getService<object>('alpha').constructor).toBe(
            (await import(`${basePath}/services/alpha.mjs`)).default,
          );

          // The events and the logs are the ones of a search
          expect(beforeAllHandler).toHaveBeenCalledTimes(1);
          expect(beforeOneHandler).toHaveBeenCalledTimes(1);
          expect(beforeOneHandler.mock.calls[0][0].getModulePath()).toEqual(
            `${basePath}/services/alpha.mjs`,
          );
          expect(afterOneHandler).toHaveBeenCalledTimes(1);
          expect(afterAllHandler).toHaveBeenCalledTimes(1);
          expect(log.mock.calls).toEqual([
            // A file that holds no service is told at once, a service once its listeners were called
            [
              'debug',
              'service-loader',
              'File without a service skipped',
              undefined,
              { file: `${basePath}/services/helpers.mjs` },
            ],
            [
              'debug',
              'service-loader',
              'Service registered',
              undefined,
              { name: 'alpha', file: `${basePath}/services/alpha.mjs` },
            ],
            ['info', 'service-loader', 'Services loaded', undefined, { files: 2, services: 1 }],
          ]);
        });

        it('should keep searching the directory in the development environment', async () => {
          globSpy.mockResolvedValueOnce([]);

          await init('development');

          expect(globSpy).toHaveBeenCalledTimes(1);
          expect(beforeOneHandler).not.toHaveBeenCalled();
        });

        it('should write the types of the services it found in the development environment', async () => {
          globSpy.mockResolvedValueOnce([
            `${basePath}/services/alpha.mjs`,
            `${basePath}/services/helpers.mjs`,
          ]);

          await init('development');

          // The class a file exports by default, under the name of its service
          expect(await fs.readFile(`${basePath}/alliage-services.d.ts`, 'utf8')).toContain(
            '  interface ServiceRegistry {\n    "alpha": InstanceType<typeof import("./services/alpha.mjs").default>;\n  }\n',
          );
        });

        it('should not write the types outside of the development environment', async () => {
          await fs.rm(`${basePath}/alliage-services.mjs`);
          globSpy.mockResolvedValueOnce([`${basePath}/services/alpha.mjs`]);

          await init('production');

          await expect(fs.access(`${basePath}/alliage-services.d.ts`)).rejects.toThrow();
        });

        it('should search the directory when nothing was compiled', async () => {
          await fs.rm(`${basePath}/alliage-services.mjs`);
          globSpy.mockResolvedValueOnce([`${basePath}/services/alpha.mjs`]);

          const container = await init('production');

          expect(globSpy).toHaveBeenCalledTimes(1);
          expect(container.getService('alpha')).toBeDefined();
        });
      });
    });
  });
});
