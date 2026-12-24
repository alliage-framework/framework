import { INITIALIZATION_CONTEXT, Arguments, PrimitiveContainer } from '@alliage/framework';
import { defineService, ServiceContainer } from '@alliage/di';
import { describe, it, expect, vi } from 'vitest';

import { AbstractLifeCycleAwareModule } from '../module';
import { EventManager } from '../event-manager';
import {
  INIT_EVENTS,
  INSTALL_EVENTS,
  BUILD_EVENTS,
  RUN_EVENTS,
  LifeCycleInitEvent,
  PreInitEvent,
  PreBuildEvent,
  PostRunEvent,
  on,
} from '../events';

describe('lifecycle/module', () => {
  describe('AbstractLifeCycleAwareModule', () => {
    const fakeEventHandler = () => {};
    const registerServicesMock = vi.spyOn(
      AbstractLifeCycleAwareModule.prototype,
      'registerServices'
    );

    class LifeCycleAwareModule extends AbstractLifeCycleAwareModule {
      getEventHandlers() {
        return {
          [INIT_EVENTS.INIT]: fakeEventHandler,
          [INSTALL_EVENTS.INSTALL]: fakeEventHandler,
          [BUILD_EVENTS.BUILD]: fakeEventHandler,
          [RUN_EVENTS.RUN]: fakeEventHandler,
          [RUN_EVENTS.POST_RUN]: undefined,
        };
      }
    }

    const lcaModule = new LifeCycleAwareModule();
    const pc = new PrimitiveContainer({});
    const sc = new ServiceContainer();
    // Modules look the event manager up by its class
    const eventManagerMock = Object.assign(Object.create(EventManager.prototype), {
      on: vi.fn(),
    });

    pc.set('service_container', sc);
    sc.addService('event_manager', eventManagerMock);

    describe('#getKernelEventHandlers', () => {
      it('should return the list of kernel event handlers', () => {
        expect(lcaModule.getKernelEventHandlers()).toEqual({
          init: lcaModule.onInit,
        });
      });
    });

    describe('#onInit', () => {
      it('should listen to PRE_INIT to register services and listen to events returned by #getEventHandlers', () => {
        lcaModule.onInit(Arguments.create(), 'test', pc);
        expect(eventManagerMock.on.mock.calls).toEqual([
          [PreInitEvent, expect.anything()],
          [INIT_EVENTS.INIT, fakeEventHandler],
          [INSTALL_EVENTS.INSTALL, fakeEventHandler],
          [BUILD_EVENTS.BUILD, fakeEventHandler],
          [RUN_EVENTS.RUN, fakeEventHandler],
        ]);

        const preInitEvent = new LifeCycleInitEvent(INIT_EVENTS.PRE_INIT, {
          context: INITIALIZATION_CONTEXT.RUN,
          env: 'test',
          serviceContainer: sc,
          args: Arguments.create(),
        });

        eventManagerMock.on.mock.calls[0][1](preInitEvent);
        expect(registerServicesMock).toHaveBeenCalledTimes(1);
        expect(registerServicesMock).toHaveBeenCalledWith(sc, 'test');
      });
    });

    describe('#provides', () => {
      class DummyService {}
      const providedEventHandler = () => {};

      class ProvidingModule extends AbstractLifeCycleAwareModule {
        provides = [
          defineService('dummy_service', DummyService),
          { eventHandlers: { [BUILD_EVENTS.PRE_BUILD]: providedEventHandler, unused: undefined } },
        ];

        getEventHandlers() {
          return { [INIT_EVENTS.INIT]: fakeEventHandler };
        }
      }

      it('should register the provided services on PRE_INIT and listen to the provided event handlers', () => {
        eventManagerMock.on.mockClear();
        const container = new ServiceContainer();
        container.addService('event_manager', eventManagerMock);
        const primitiveContainer = new PrimitiveContainer({});
        primitiveContainer.set('service_container', container);

        new ProvidingModule().onInit(Arguments.create(), 'test', primitiveContainer);
        expect(eventManagerMock.on.mock.calls).toEqual([
          [PreInitEvent, expect.anything()],
          [BUILD_EVENTS.PRE_BUILD, providedEventHandler],
          [INIT_EVENTS.INIT, fakeEventHandler],
        ]);

        eventManagerMock.on.mock.calls[0][1](
          new LifeCycleInitEvent(INIT_EVENTS.PRE_INIT, {
            context: INITIALIZATION_CONTEXT.RUN,
            env: 'test',
            serviceContainer: container,
            args: Arguments.create(),
          }),
        );
        expect(container.getInstanceOf(DummyService)).toBeInstanceOf(DummyService);
      });

      it('should initially be empty', () => {
        class BasicModule extends AbstractLifeCycleAwareModule {}

        expect(new BasicModule().provides).toEqual([]);
      });
    });

    describe('#getEventHandlers', () => {
      it('should initially return a empty list of events', () => {
        class BasicModule extends AbstractLifeCycleAwareModule {}
        const bm = new BasicModule();

        expect(bm.getEventHandlers()).toEqual([]);
      });

      it('should subscribe the bindings it returns, and those of what the module provides', () => {
        const preBuild = on(PreBuildEvent, () => {});
        const postRun = on(PostRunEvent, () => {});

        class BindingModule extends AbstractLifeCycleAwareModule {
          provides = [{ eventHandlers: [preBuild] }];

          getEventHandlers() {
            return [postRun];
          }
        }

        eventManagerMock.on.mockClear();
        new BindingModule().onInit(Arguments.create(), 'test', pc);

        expect(eventManagerMock.on.mock.calls).toEqual([
          [PreInitEvent, expect.anything()],
          [preBuild],
          [postRun],
        ]);
      });
    });
  });
});
