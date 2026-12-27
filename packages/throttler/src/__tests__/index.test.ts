import { ServiceContainer } from '@alliage/di';
import { EventManager, PostInitEvent } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import { AdapterNotFoundEvent, AdapterPreControllerEvent } from '@alliage/webserver';
import { describe, it, expect, vi } from 'vitest';

import { config } from '../config';
import { MemoryThrottlerStorage } from '../storage';
import { Throttler } from '../throttler';
import ThrottlerModule, { THROTTLER_PRIORITY } from '..';

describe('throttler', () => {
  describe('ThrottlerModule', () => {
    const module = new ThrottlerModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });

      it('should provide the memory storage and the throttler, under their names', () => {
        expect(
          module.provides.flatMap((provided) =>
            provided.kind === 'service' ? [[provided.name, provided.ctor]] : [],
          ),
        ).toEqual([
          ['throttler-memory-storage', MemoryThrottlerStorage],
          ['throttler', Throttler],
        ]);
      });
    });

    describe('#getEventHandlers', () => {
      it('should listen to PRE_CONTROLLER with the priority of the throttler, and to NOT_FOUND', () => {
        expect(THROTTLER_PRIORITY).toBe(300);
        expect(module.getEventHandlers()).toEqual([
          { type: '@lifecycle/INIT_EVENTS/POST_INIT', listener: module.handlePostInit },
          {
            type: '@webserver/ADAPTER_EVENTS/PRE_CONTROLLER',
            listener: module.handlePreController,
            priority: 300,
          },
          { type: '@webserver/ADAPTER_EVENTS/NOT_FOUND', listener: module.handleNotFound },
        ]);
      });
    });

    describe('handlers', () => {
      const createContainer = () => {
        const serviceContainer = new ServiceContainer();
        serviceContainer.addService('event_manager', new EventManager());
        serviceContainer.addService('logger_factory', new LoggerFactory());
        serviceContainer.setParameter('throttler', {
          storage: 'memory',
          headers: true,
          throttles: { default: { limit: 1, ttl: 60000 } },
        });
        module.provides.forEach(
          (provided) => provided.kind === 'service' && serviceContainer.register(provided),
        );
        return serviceContainer;
      };
      const exchange = { request: { name: 'request' }, response: { name: 'response' } } as any;

      it('should not build the throttler before a request needs it', () => {
        const serviceContainer = createContainer();
        const getInstanceOf = vi.spyOn(serviceContainer, 'getInstanceOf');
        module.handlePostInit(new PostInitEvent({ serviceContainer } as any));

        expect(getInstanceOf).not.toHaveBeenCalled();
      });

      it('should give the request and its action to the throttler on PRE_CONTROLLER', async () => {
        const serviceContainer = createContainer();
        module.handlePostInit(new PostInitEvent({ serviceContainer } as any));
        const handle = vi
          .spyOn(serviceContainer.getInstanceOf(Throttler), 'handle')
          .mockResolvedValue();
        const controller = { name: 'controller' } as any;
        const handler = () => {};

        await module.handlePreController(
          new AdapterPreControllerEvent({
            ...exchange,
            controller,
            handler,
            arguments: [],
            adapter: 'test-adapter',
          }),
        );

        expect(handle).toHaveBeenCalledWith(exchange.request, exchange.response, controller, handler);
      });

      it('should give the request alone to the throttler on NOT_FOUND', async () => {
        const serviceContainer = createContainer();
        module.handlePostInit(new PostInitEvent({ serviceContainer } as any));
        const handle = vi
          .spyOn(serviceContainer.getInstanceOf(Throttler), 'handle')
          .mockResolvedValue();

        await module.handleNotFound(
          new AdapterNotFoundEvent({ ...exchange, adapter: 'test-adapter' }),
        );

        expect(handle).toHaveBeenCalledWith(exchange.request, exchange.response);
      });
    });
  });
});
