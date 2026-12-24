import { Arguments, INITIALIZATION_CONTEXT } from '@alliage/framework';
import { describe, it, expect, afterEach, vi } from 'vitest';

import {
  EventManager,
  INIT_EVENTS,
  PostInitEvent,
  PostRunEvent,
  PreInitEvent,
  on,
} from '@alliage/lifecycle';
import { ServiceContainer } from '@alliage/di';

import EventsListenerLoaderModule from '..';
import { AbstractEventsListener } from '../events-listener';

describe('events-listener-loader', () => {
  describe('EventsListenerLoaderModule', () => {
    const module = new EventsListenerLoaderModule();

    describe('#getEventHandlers', () => {
      it('should listen to the INIT_EVENTS.POST_INIT event', () => {
        expect(module.getEventHandlers()).toEqual([
          { type: INIT_EVENTS.POST_INIT, listener: module.handlePostInit },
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
        getEventHandlers() {
          return {
            event1: this.event1Handler,
          };
        }

        event1Handler() {}
      }

      class EL2 extends AbstractEventsListener {
        getEventHandlers() {
          return {
            'event2-1': this.event21Handler,
            'event2-2': this.event22Handler,
          };
        }

        event21Handler() {}

        event22Handler() {}
      }

      class EL3 extends AbstractEventsListener {
        getEventHandlers() {
          return {
            [INIT_EVENTS.PRE_INIT]: this.event3Handler,
          };
        }

        event3Handler() {}
      }

      class EL4 extends AbstractEventsListener {
        binding = on(PostRunEvent, () => {});

        getEventHandlers() {
          return [this.binding];
        }
      }

      class EL5 extends AbstractEventsListener {
        getEventHandlers() {
          return [on(PreInitEvent, () => {})];
        }
      }

      serviceContainer.registerService('el1', EL1);
      serviceContainer.registerService('el2', EL2);

      const payload = {
        context: INITIALIZATION_CONTEXT.RUN,
        args: Arguments.create(),
        env: 'test',
        serviceContainer,
      };
      const event = new PostInitEvent(payload);

      it('should listen to all events defined in events handlers', async () => {
        await module.handlePostInit(event);

        expect(onMock.mock.calls).toEqual([
          [{ type: 'event1', listener: EL1.prototype.event1Handler }],
          [{ type: 'event2-1', listener: EL2.prototype.event21Handler }],
          [{ type: 'event2-2', listener: EL2.prototype.event22Handler }],
        ]);
      });

      it('should listen to the bindings of an events listener', async () => {
        const container = new ServiceContainer();
        container.addService('event_manager', eventManager);
        container.registerService('el4', EL4);

        await module.handlePostInit(new PostInitEvent({ ...payload, serviceContainer: container }));

        expect(onMock.mock.calls).toEqual([[container.getInstanceOf(EL4).binding]]);
      });

      it('should throw an error if the bindings of an events listener subscribe to INIT_EVENTS', () => {
        const container = new ServiceContainer();
        container.addService('event_manager', eventManager);
        container.registerService('el5', EL5);

        expect(() =>
          module.handlePostInit(new PostInitEvent({ ...payload, serviceContainer: container })),
        ).toThrow("Events listener can't listen to events happening during the initialization phase");
      });

      it('should throw an error if events listener subscribe to INIT_EVENTS', async () => {
        serviceContainer.registerService('el3', EL3);
        let error;

        try {
          await module.handlePostInit(event);
        } catch (e) {
          error = e;
        }

        expect(error).toBeInstanceOf(Error);
        expect(error.message).toEqual(
          "Events listener can't listen to events happening during the initialization phase",
        );
      });
    });
  });
}); 