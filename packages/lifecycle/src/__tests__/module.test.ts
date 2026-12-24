import { INITIALIZATION_CONTEXT, Arguments, PrimitiveContainer } from '@alliage/framework';
import { defineService, ServiceContainer } from '@alliage/di';
import { describe, it, expect, vi } from 'vitest';

import { AbstractLifeCycleAwareModule } from '../module';
import { EventManager } from '../event-manager';
import {
  BuildEvent,
  InitEvent,
  InstallEvent,
  PreBuildEvent,
  PreInitEvent,
  RunEvent,
  on,
} from '../events';

describe('lifecycle/module', () => {
  describe('AbstractLifeCycleAwareModule', () => {
    const fakeEventHandler = () => {};
    const registerServicesMock = vi.spyOn(
      AbstractLifeCycleAwareModule.prototype,
      'registerServices'
    );

    const bindings = [
      on(InitEvent, fakeEventHandler),
      on(InstallEvent, fakeEventHandler),
      on(BuildEvent, fakeEventHandler),
      on(RunEvent, fakeEventHandler),
    ];

    class LifeCycleAwareModule extends AbstractLifeCycleAwareModule {
      getEventHandlers() {
        return bindings;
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

    const createPreInitEvent = (serviceContainer: ServiceContainer) =>
      new PreInitEvent({
        context: INITIALIZATION_CONTEXT.RUN,
        env: 'test',
        serviceContainer,
        arguments: Arguments.create(),
      });

    describe('#getKernelEventHandlers', () => {
      it('should return the list of kernel event handlers', () => {
        expect(lcaModule.getKernelEventHandlers()).toEqual({
          init: lcaModule.onInit,
        });
      });
    });

    describe('#onInit', () => {
      it('should listen to PreInitEvent to register services and subscribe the bindings returned by #getEventHandlers', () => {
        lcaModule.onInit(Arguments.create(), 'test', pc);
        expect(eventManagerMock.on.mock.calls).toEqual([
          [PreInitEvent, expect.anything()],
          ...bindings.map((binding) => [binding]),
        ]);

        eventManagerMock.on.mock.calls[0][1](createPreInitEvent(sc));
        expect(registerServicesMock).toHaveBeenCalledTimes(1);
        expect(registerServicesMock).toHaveBeenCalledWith(sc, 'test');
      });

      it('should refuse a map of handlers by event name', async () => {
        class MapModule extends AbstractLifeCycleAwareModule {
          getEventHandlers() {
            return { '@lifecycle/INIT_EVENTS/INIT': fakeEventHandler };
          }
        }

        await expect(new MapModule().onInit(Arguments.create(), 'test', pc)).rejects.toThrow(
          'MapModule.getEventHandlers() must return a list of bindings: [on(MyEvent, handler)]',
        );
      });
    });

    describe('#provides', () => {
      class DummyService {}
      const providedBinding = on(PreBuildEvent, () => {});
      const ownBinding = on(InitEvent, fakeEventHandler);

      class ProvidingModule extends AbstractLifeCycleAwareModule {
        provides = [defineService('dummy_service', DummyService), { eventHandlers: [providedBinding] }];

        getEventHandlers() {
          return [ownBinding];
        }
      }

      it('should register the provided services on PreInitEvent and subscribe the provided bindings', () => {
        eventManagerMock.on.mockClear();
        const container = new ServiceContainer();
        container.addService('event_manager', eventManagerMock);
        const primitiveContainer = new PrimitiveContainer({});
        primitiveContainer.set('service_container', container);

        new ProvidingModule().onInit(Arguments.create(), 'test', primitiveContainer);
        expect(eventManagerMock.on.mock.calls).toEqual([
          [PreInitEvent, expect.anything()],
          [providedBinding],
          [ownBinding],
        ]);

        eventManagerMock.on.mock.calls[0][1](createPreInitEvent(container));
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
    });
  });
});
