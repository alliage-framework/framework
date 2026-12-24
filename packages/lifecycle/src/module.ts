import { AbstractModule, PrimitiveContainer, Arguments } from '@alliage/framework';
import { ServiceContainer, ServiceDefinition } from '@alliage/di';

import { EventBinding, PreInitEvent } from './events.js';
import { EventManager } from './event-manager.js';

/**
 * What a module can list in `provides`: a service definition, or anything that
 * brings its own event handlers (a configuration definition does, to get loaded)
 */
export type Provided = ServiceDefinition | { readonly eventHandlers: EventBinding[] };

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

    const eventHandlers = this.getEventHandlers();
    // What an application returns is checked: a map of handlers by event name, as
    // getEventHandlers() once returned, would otherwise fail without saying why
    if (!Array.isArray(eventHandlers)) {
      throw new TypeError(
        `${this.constructor.name}.getEventHandlers() must return a list of bindings: [on(MyEvent, handler)]`,
      );
    }
    [
      ...this.provides.flatMap((provided) => ('eventHandlers' in provided ? provided.eventHandlers : [])),
      ...eventHandlers,
    ].forEach((binding) => eventManager.on(binding));
  };

  registerServices(_serviceContainer: ServiceContainer, _env: string) {}

  /**
   * The events the module listens to: `[on(MyEvent, this.handleMyEvent)]`.
   */
  getEventHandlers(): EventBinding[] {
    return [];
  }
}
