import path from 'path';
import { promises as fs } from 'fs';

import { defineService, Dependency, instanceOf } from '@alliage/di';
import { INITIALIZATION_CONTEXT } from '@alliage/framework';
import { LoggerFactory } from '@alliage/logger';
import {
  AbstractLifeCycleAwareModule,
  EventManager,
  InitEvent,
  on,
  PreInitEvent,
} from '@alliage/lifecycle';

import { config as moduleConfig } from './config.js';
import { findServiceFiles, ServiceCompiler } from './compiler.js';
import { writeServicesTypes } from './types.js';
import { ServiceDecoratorTarget } from './decorators/index.js';
import { extractServiceDefinition } from './decorators/extractors/index.js';
import {
  ServiceLoaderBeforeAllEvent,
  ServiceLoaderAfterAllEvent,
  ServiceLoaderBeforeOneEvent,
  ServiceLoaderAfterOneEvent,
} from './events.js';
import { pathToFileURL } from 'url';

export default class ServiceLoaderModule extends AbstractLifeCycleAwareModule {
  provides = [moduleConfig, defineService('service_compiler', ServiceCompiler, [])];

  getEventHandlers() {
    return [on(PreInitEvent, this.handlePreInit), on(InitEvent, this.handleInit)];
  }

  /**
   * Registers the build task that compiles the list of the services. It is a task of the
   * builder, which is only installed where an application is built: it is imported when a build
   * starts, and never by the application that runs.
   */
  handlePreInit = async (event: PreInitEvent) => {
    if (event.getContext() !== INITIALIZATION_CONTEXT.BUILD) {
      return;
    }
    try {
      const { ServicesTask } = await import('./task.js');
      event
        .getServiceContainer()
        .registerService('services_task', ServicesTask, [instanceOf(ServiceCompiler)]);
    } catch (e) {
      // A build without the builder has no task to run; anything else is a real failure
      const { code, message } = e as NodeJS.ErrnoException;
      if (code !== 'ERR_MODULE_NOT_FOUND' || !message.includes('@alliage/builder')) {
        throw e;
      }
    }
  };

  handleInit = async (event: InitEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    const log = serviceContainer.getInstanceOf(LoggerFactory).getLogger('service-loader');
    let servicesCount = 0;

    const config = serviceContainer.getParameter(moduleConfig);
    const servicesConfig = config;

    const beforeAllEvent = await eventManager.emit(
      new ServiceLoaderBeforeAllEvent({
        basePath: servicesConfig.basePath,
        paths: servicesConfig.paths,
        exclude: servicesConfig.exclude || [],
      }),
    );

    const basePath = beforeAllEvent.getBasePath();
    const paths = beforeAllEvent.getPaths();
    const exclude = beforeAllEvent.getExclude();

    const compiler = serviceContainer.getInstanceOf(ServiceCompiler);
    compiler.paths = paths;
    compiler.exclude = exclude;

    // Development searches the directory, where files come and go. Elsewhere the compiled list
    // is read when there is one: an application that was not built, or has no builder, still starts
    const compiledFilePath = compiler.getFilePath(basePath);
    const compiled =
      event.getEnv() !== 'development' &&
      (await fs.access(compiledFilePath).then(
        () => true,
        () => false,
      ));

    // Each file with what it exports: the compiled list imports them itself
    const modules: [string, { default?: ServiceDecoratorTarget }][] = compiled
      ? (await import(pathToFileURL(compiledFilePath).href)).default.map(
          ([file, module]: [string, object]) => [path.resolve(basePath, file), module],
        )
      : await Promise.all(
          (await findServiceFiles(basePath, paths, exclude)).map(async (file) => [
            file,
            await import(pathToFileURL(file).href),
          ]),
        );
    const filesCount = modules.length;
    const registered: [name: string, file: string][] = [];

    await Promise.all(
      modules.map(async ([file, module]) => {
        const service = module.default ?? (module as ServiceDecoratorTarget);
        const definition = extractServiceDefinition(service);
        if (!definition) {
          log.debug('File without a service skipped', { file });
          return;
        }
        const beforeOneEvent = await eventManager.emit(
          new ServiceLoaderBeforeOneEvent({
            modulePath: file,
            name: definition.name,
            constructor: service,
            dependencies: definition.dependencies,
          }),
        );

        const name = beforeOneEvent.getName();
        const ctor = beforeOneEvent.getConstructor();
        const deps = beforeOneEvent.getDependencies();

        serviceContainer.registerService(name, ctor, deps as Dependency[]);
        servicesCount += 1;
        registered.push([name, file]);
        log.debug('Service registered', { name, file });

        await eventManager.emit(
          new ServiceLoaderAfterOneEvent({
            modulePath: file,
            name,
            constructor: ctor,
            dependencies: deps,
          }),
        );
      }),
    );

    // What types the names of these services in the application, kept up to date while developing
    if (event.getEnv() === 'development') {
      await writeServicesTypes(basePath, registered);
    }

    await eventManager.emit(new ServiceLoaderAfterAllEvent({ basePath, paths, exclude }));

    // An installation starts a script for every phase and dependency: a detail there
    const level = event.getContext() === INITIALIZATION_CONTEXT.INSTALL ? 'debug' : 'info';
    log[level]('Services loaded', { files: filesCount, services: servicesCount });
  };
}

export * from './config.js';
export { ServiceCompiler, ServiceCompilationError } from './compiler.js';
export * from './events.js';
export * from './decorators/index.js';
