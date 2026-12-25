import {
  EventManager,
  AbstractLifeCycleAwareModule,
  InitEvent,
  on,
  PostInitEvent,
  PreInitEvent,
} from '@alliage/lifecycle';

import { LoggerFactory } from '@alliage/logger';

import { AbstractEventsListener } from './events-listener/index.js';

// The listeners are subscribed on PostInitEvent: these would never be called
const UNAVAILABLE_EVENTS: string[] = [PreInitEvent.type, InitEvent.type, PostInitEvent.type];

export default class EventsListernerLoaderModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [on(PostInitEvent, this.handlePostInit)];
  }

  handlePostInit = (event: PostInitEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    const log = serviceContainer.getInstanceOf(LoggerFactory).getLogger('events-listener-loader');

    const eventsListener = serviceContainer.getAllInstancesOf(AbstractEventsListener);

    eventsListener.forEach((listener) => {
      const eventHandlers = listener.getEventHandlers();
      // What an application returns is checked: a map of handlers by event name, as
      // getEventHandlers() once returned, would otherwise fail without saying why
      if (!Array.isArray(eventHandlers)) {
        throw new TypeError(
          `${listener.constructor.name}.getEventHandlers() must return a list of bindings: [on(MyEvent, handler)]`,
        );
      }

      eventHandlers.forEach((binding) => {
        if (UNAVAILABLE_EVENTS.includes(binding.type)) {
          throw new Error(
            `Events listener can't listen to events happening during the initialization phase`,
          );
        }
        eventManager.on(binding);
      });
      log.debug('Listener subscribed', {
        listener: listener.constructor.name,
        events: eventHandlers.map((binding) => binding.type),
      });
    });
  };
}

export * from './events-listener/index.js';
