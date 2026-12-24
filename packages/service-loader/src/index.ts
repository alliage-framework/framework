import path from 'path';
import { glob } from 'glob';

import { Dependency } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager, InitEvent, on } from '@alliage/lifecycle';

import { config as moduleConfig } from './config.js';
import { extractServiceDefinition } from './decorators/extractors/index.js';
import {
  ServiceLoaderBeforeAllEvent,
  ServiceLoaderAfterAllEvent,
  ServiceLoaderBeforeOneEvent,
  ServiceLoaderAfterOneEvent,
} from './events.js';
import { pathToFileURL } from 'url';

export default class ServiceLoaderModule extends AbstractLifeCycleAwareModule {
  provides = [moduleConfig];

  getEventHandlers() {
    return [on(InitEvent, this.handleInit)];
  }

  handleInit = async (event: InitEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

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

    await Promise.all(
      paths.map(async (pattern) => {
        const files = await glob(pattern, {
          cwd: path.resolve(basePath),
          absolute: true,
          nodir: true,
          ignore: exclude as string[],
        });
        await Promise.all(
          files.map(async (file) => {
            const module = await import(pathToFileURL(file).href);
            const service = module.default ?? module;
            const definition = extractServiceDefinition(service);
            if (!definition) {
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
      }),
    );

    await eventManager.emit(new ServiceLoaderAfterAllEvent({ basePath, paths, exclude }));
  };
}

export * from './config.js';
export * from './events.js';
export * from './decorators/index.js';
