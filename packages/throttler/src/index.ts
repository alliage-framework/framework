import { ServiceContainer, allInstancesOf, defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager, PostInitEvent, on } from '@alliage/lifecycle';
import { logger } from '@alliage/logger';
import { AdapterNotFoundEvent, AdapterPreControllerEvent } from '@alliage/webserver';

import { config } from './config.js';
import { AbstractThrottlerStorage, MemoryThrottlerStorage } from './storage/index.js';
import { Throttler } from './throttler.js';

/**
 * The priority the requests are counted with on the PRE_CONTROLLER event: before the
 * listeners that may refuse them, so that a refused request is counted too
 */
export const THROTTLER_PRIORITY = 300;

export default class ThrottlerModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('throttler-memory-storage', MemoryThrottlerStorage),
    defineService('throttler', Throttler, [
      parameter(config),
      allInstancesOf(AbstractThrottlerStorage),
      instanceOf(EventManager),
      logger('throttler'),
    ]),
  ];

  private serviceContainer!: ServiceContainer;

  getEventHandlers() {
    return [
      on(PostInitEvent, this.handlePostInit),
      on(AdapterPreControllerEvent, this.handlePreController, { priority: THROTTLER_PRIORITY }),
      on(AdapterNotFoundEvent, this.handleNotFound),
    ];
  }

  handlePostInit = (event: PostInitEvent) => {
    this.serviceContainer = event.getServiceContainer();
  };

  handlePreController = (event: AdapterPreControllerEvent) =>
    this.getThrottler().handle(
      event.getRequest(),
      event.getResponse(),
      event.getController(),
      event.getHandler(),
    );

  handleNotFound = (event: AdapterNotFoundEvent) =>
    this.getThrottler().handle(event.getRequest(), event.getResponse());

  // Asked for at each request: the container builds it at the first one, and the storages of
  // the application with it, which a script that serves no request has no use for
  private getThrottler() {
    return this.serviceContainer.getInstanceOf(Throttler);
  }
}

export * from './config.js';
export * from './decorations.js';
export * from './errors.js';
export * from './events.js';
export * from './storage/index.js';
export * from './throttler.js';
