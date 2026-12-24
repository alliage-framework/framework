import {
  EventManager,
  AbstractLifeCycleAwareModule,
  INIT_EVENTS,
  on,
  PostInitEvent,
} from '@alliage/lifecycle';

import { AbstractEventsListener } from './events-listener/index.js';

const UNAVAILABLE_EVENTS: string[] = [
  INIT_EVENTS.PRE_INIT,
  INIT_EVENTS.INIT,
  INIT_EVENTS.POST_INIT,
];

export default class EventsListernerLoaderModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [on(PostInitEvent, this.handlePostInit)];
  }

  handlePostInit = (event: PostInitEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    const eventsListener = serviceContainer.getAllInstancesOf(AbstractEventsListener);

    eventsListener.forEach((listener) => {
      const eventHandlers = listener.getEventHandlers();
      const bindings = Array.isArray(eventHandlers)
        ? eventHandlers
        : Object.entries(eventHandlers).map(([type, handler]) => ({ type, listener: handler }));

      bindings.forEach((binding) => {
        if (UNAVAILABLE_EVENTS.includes(binding.type)) {
          throw new Error(
            `Events listener can't listen to events happening during the initialization phase`,
          );
        }
        eventManager.on(binding);
      });
    });
  };
}

export * from './events-listener/index.js';
