import { Arguments, INITIALIZATION_CONTEXT } from '@alliage/framework';
import { describe, it, expect, afterEach, vi } from 'vitest';

import {
  EventManager,
  PostInitEvent,
  PostRunEvent,
  PreInitEvent,
  PreRunEvent,
  on,
} from '@alliage/lifecycle';
import { ServiceContainer } from '@alliage/di';

import EventsListenerLoaderModule from '..';
import { AbstractEventsListener } from '../events-listener';

describe('events-listener-loader', () => {
  describe('EventsListenerLoaderModule', () => {
    const module = new EventsListenerLoaderModule();

    describe('#getEventHandlers', () => {
      it('should listen to the @lifecycle/INIT_EVENTS/POST_INIT event', () => {
        expect(module.getEventHandlers()).toEqual([
          { type: '@lifecycle/INIT_EVENTS/POST_INIT', listener: module.handlePostInit },
        ]);
      });
    });

    describe('#handlePostInit', () => {
      const serviceContainer = new ServiceContainer();
      const eventManager = new EventManager();

      serviceContainer.addService('event_manager', eventManager);

      const onMock = vi.spyOn(eventManager, 'on');

      afterEach(() => {
        onMock.mockReset();
      });

      class EL1 extends AbstractEventsListener {
        bindings = [on(PostRunEvent, () => {})];

        getEventHandlers() {
          return this.bindings;
        }
      }

      class EL2 extends AbstractEventsListener {
        bindings = [on(PreRunEvent, () => {}), on(PostRunEvent, () => {})];

        getEventHandlers() {
          return this.bindings;
        }
      }

      class EL3 extends AbstractEventsListener {
        getEventHandlers() {
          return [on(PreInitEvent, () => {})];
        }
      }

      // What an events listener returned before the events had a class
      class EL4 extends AbstractEventsListener {
        getEventHandlers() {
          return { '@lifecycle/RUN_EVENTS/PRE_RUN': () => {} };
        }
      }

      const handlePostInit = (services: Record<string, new () => AbstractEventsListener>) => {
        const serviceContainer = new ServiceContainer();
        serviceContainer.addService('event_manager', eventManager);
        Object.entries(services).forEach(([name, service]) =>
          serviceContainer.registerService(name, service),
        );
        module.handlePostInit(
          new PostInitEvent({
            context: INITIALIZATION_CONTEXT.RUN,
            arguments: Arguments.create(),
            env: 'test',
            serviceContainer,
          }),
        );
        return serviceContainer;
      };

      it('should subscribe the bindings of every events listener', () => {
        const serviceContainer = handlePostInit({ el1: EL1, el2: EL2 });

        expect(onMock.mock.calls).toEqual(
          [
            ...serviceContainer.getInstanceOf(EL1).bindings,
            ...serviceContainer.getInstanceOf(EL2).bindings,
          ].map((binding) => [binding]),
        );
      });

      it('should throw an error if an events listener subscribes to an init event', () => {
        expect(() => handlePostInit({ el3: EL3 })).toThrow(
          "Events listener can't listen to events happening during the initialization phase",
        );
      });

      it('should refuse a map of handlers by event name', () => {
        expect(() => handlePostInit({ el4: EL4 })).toThrow(
          'EL4.getEventHandlers() must return a list of bindings: [on(MyEvent, handler)]',
        );
      });
    });
  });
}); 