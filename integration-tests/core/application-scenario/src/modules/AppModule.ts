import path from 'path';
import { z } from 'zod';
import { allInstancesOf, defineService, parameter, ServiceContainer } from '@alliage/di';
import {
  AbstractLifeCycleAwareModule,
  BuildEvent,
  InitEvent,
  InstallEvent,
  on,
  PostBuildEvent,
  PostInitEvent,
  PostInstallEvent,
  PostRunEvent,
  PreBuildEvent,
  PreInitEvent,
  PreInstallEvent,
  PreRunEvent,
  RunEvent,
} from '@alliage/lifecycle';
import {
  ConfigPostFileParseEvent,
  ConfigPostLoadEvent,
  ConfigPreLoadEvent,
  defineConfig,
} from '@alliage/config-loader';
import { LoggerFactory } from '@alliage/logger';
import { ServiceLoaderAfterAllEvent, ServiceLoaderBeforeAllEvent } from '@alliage/service-loader';

import { AbstractPlugin } from '../lib/AbstractPlugin.js';
import { Greeter } from '../lib/Greeter.js';
import { Registry } from '../lib/Registry.js';
import { trace } from '../trace.js';

export const appConfig = defineConfig(
  'app',
  z.strictObject({
    greeting: z.string(),
    port: z.number(),
    debug: z.boolean(),
    tags: z.array(z.string()),
    extra: z.record(z.string(), z.unknown()),
    retries: z.number().default(3),
  }),
);

// PostInitEvent and PreRunEvent have a handler of their own below
const TRACED_EVENTS = [
  PreInitEvent,
  InitEvent,
  PreInstallEvent,
  InstallEvent,
  PostInstallEvent,
  PreBuildEvent,
  BuildEvent,
  PostBuildEvent,
  RunEvent,
  PostRunEvent,
  ConfigPreLoadEvent,
  ConfigPostLoadEvent,
  ServiceLoaderBeforeAllEvent,
  ServiceLoaderAfterAllEvent,
];

/**
 * What an application's own module looks like: a configuration, services, and listeners on the
 * events of the other modules
 */
export default class AppModule extends AbstractLifeCycleAwareModule {
  provides = [
    appConfig,
    defineService('greeter', Greeter, [parameter(appConfig, (config) => config.greeting)]),
  ];

  registerServices(serviceContainer: ServiceContainer, env: string) {
    trace(`app-module registerServices (env: ${env})`);
    serviceContainer.registerService('registry', Registry, [allInstancesOf(AbstractPlugin)]);
    // Before the configuration files are read: kept by the logger until it is configured
    if (process.env.APP_EARLY_WARNING) {
      serviceContainer
        .getInstanceOf(LoggerFactory)
        .getLogger('app.module')
        .warn('Early warning', { early: true });
    }
  }

  getEventHandlers() {
    return [
      ...TRACED_EVENTS.map((Event) => on(Event, (event) => trace(event.getType()))),
      on(PostInitEvent, this.handlePostInit),
      on(PreRunEvent, this.handlePreRun),
      on(ConfigPostFileParseEvent, this.handlePostFileParse),
      on(ConfigPreLoadEvent, this.handlePreLoad),
    ];
  }

  // Where the configuration is compiled to by the build, and read from in production
  handlePreLoad = (event: ConfigPreLoadEvent) => {
    if (process.env.APP_COMPILED_CONFIG_PATH) {
      event.setCompiledConfigPath(path.resolve(process.env.APP_COMPILED_CONFIG_PATH));
    }
  };

  handlePostInit = (event: PostInitEvent) => {
    trace(`${event.getType()} (context: ${event.getContext()})`);
  };

  // The service container is frozen once the initialization is over
  handlePreRun = (event: PreRunEvent) => {
    let error = 'none';
    try {
      event.getServiceContainer().registerService('too_late', Greeter, [parameter('environment')]);
    } catch (e) {
      error = (e as Error).constructor.name;
    }
    trace(`${event.getType()} (registerService: ${error})`);
  };

  // A writable event: what the listener sets is what gets loaded
  handlePostFileParse = (event: ConfigPostFileParseEvent) => {
    if (event.getFileName() === 'parameters') {
      event.setConfig({ ...event.getConfig(), addedByAppModule: true });
    }
  };
}
