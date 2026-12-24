import { AbstractModule, PrimitiveContainer, Arguments } from '@alliage/framework';
import { ServiceContainer, ServiceDefinition } from '@alliage/di';

import { EventBinding, PreInitEvent } from './events.js';
import { EventManager } from './event-manager.js';

/**
 * @deprecated Return a list of bindings from `getEventHandlers()`:
 * `[on(MyEvent, this.handleMyEvent)]`.
 */
export type LifeCycleEventHandlers = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [event: string]: (...args: any[]) => void;
};

/**
 * What a module can list in `provides`: a service definition, or anything that
 * brings its own event handlers (a configuration definition does, to get loaded)
 */
export type Provided =
  | ServiceDefinition
  | { readonly eventHandlers: EventBinding[] | LifeCycleEventHandlers };

export abstract class AbstractLifeCycleAwareModule extends AbstractModule {
  /**
   * The services and configurations of the module, each defined once: the
   * services are registered on PRE_INIT, and the generated
   * `alliage-modules.d.ts` reads their names and types from here.
   */
  provides: ReadonlyArray<Provided> = [];

  public getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (_args: Arguments, env: string, container: PrimitiveContainer) => {
    const serviceContainer = container.get<ServiceContainer>('service_container');
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    eventManager.on(PreInitEvent, (event) => {
      this.provides.forEach((provided) => {
        if (!('eventHandlers' in provided)) {
          event.getServiceContainer().register(provided);
        }
      });
      this.registerServices(event.getServiceContainer(), env);
    });

    [
      ...this.provides.map((provided) => ('eventHandlers' in provided ? provided.eventHandlers : {})),
      this.getEventHandlers(),
    ].forEach((eventHandlers) => {
      if (Array.isArray(eventHandlers)) {
        eventHandlers.forEach((binding) => eventManager.on(binding));
        return;
      }
      Object.entries(eventHandlers).forEach(([eventName, eventHandler]) => {
        if (eventHandler) {
          eventManager.on(eventName, eventHandler);
        }
      });
    });
  };

  registerServices(_serviceContainer: ServiceContainer, _env: string) {}

  /**
   * The events the module listens to: `[on(MyEvent, this.handleMyEvent)]`.
   * A map of handlers by event name is still accepted, untyped.
   */
  getEventHandlers(): EventBinding[] | LifeCycleEventHandlers {
    return [];
  }
}
