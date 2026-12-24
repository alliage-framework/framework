import { z } from 'zod';
import { allInstancesOf, defineService, parameter, ServiceContainer } from '@alliage/di';
import {
  AbstractLifeCycleAwareModule,
  BUILD_EVENTS,
  INIT_EVENTS,
  INSTALL_EVENTS,
  LifeCycleInitEvent,
  RUN_EVENTS,
} from '@alliage/lifecycle';
import {
  CONFIG_EVENTS,
  ConfigPostFileParseEvent,
  defineConfig,
} from '@alliage/config-loader';
import { SERVICE_LOADER_EVENTS } from '@alliage/service-loader';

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

const TRACED_EVENTS = [
  ...Object.values(INIT_EVENTS),
  ...Object.values(INSTALL_EVENTS),
  ...Object.values(BUILD_EVENTS),
  ...Object.values(RUN_EVENTS),
  CONFIG_EVENTS.PRE_LOAD,
  CONFIG_EVENTS.POST_LOAD,
  SERVICE_LOADER_EVENTS.BEFORE_ALL,
  SERVICE_LOADER_EVENTS.AFTER_ALL,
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
  }

  getEventHandlers() {
    return {
      ...Object.fromEntries(TRACED_EVENTS.map((name) => [name, () => trace(name)])),
      [INIT_EVENTS.POST_INIT]: this.handlePostInit,
      [RUN_EVENTS.PRE_RUN]: this.handlePreRun,
      [CONFIG_EVENTS.POST_FILE_PARSE]: this.handlePostFileParse,
    };
  }

  handlePostInit = (event: LifeCycleInitEvent) => {
    trace(`${INIT_EVENTS.POST_INIT} (context: ${event.getContext()})`);
  };

  // The service container is frozen once the initialization is over
  handlePreRun = (event: LifeCycleInitEvent) => {
    let error = 'none';
    try {
      event.getServiceContainer().registerService('too_late', Greeter, [parameter('environment')]);
    } catch (e) {
      error = (e as Error).constructor.name;
    }
    trace(`${RUN_EVENTS.PRE_RUN} (registerService: ${error})`);
  };

  // A writable event: what the listener sets is what gets loaded
  handlePostFileParse = (event: ConfigPostFileParseEvent) => {
    if (event.getFileName() === 'parameters') {
      event.setConfig({ ...event.getConfig(), addedByAppModule: true });
    }
  };
}
