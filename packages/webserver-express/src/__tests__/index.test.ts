import { describe, it, expect, vi } from 'vitest';
import { DEPENDENCY, instanceOf, ParameterDependency, ServiceContainer } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';

import { config, CONFIG_NAME } from '../config.js';
import WebserverExpressModule from '../index.js';
import { ExpressAdapter } from '../adapter/index.js';

describe('webserver-express', () => {
  describe('WebserverExpressModule', () => {
    const module = new WebserverExpressModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });
    });

    describe('#getEventHandlers', () => {
      it('should not listen to any event by itself', () => {
        expect(module.getEventHandlers()).toEqual([]);
      });
    });

    describe('#registerServices', () => {
      it('should register the web process', () => {
        const serviceContainer = new ServiceContainer();
        const registerServiceSpy = vi.spyOn(serviceContainer, 'registerService');

        module.provides.forEach(
          (provided) => provided.kind === 'service' && serviceContainer.register(provided),
        );

        expect(registerServiceSpy).toHaveBeenCalledWith(
          'webserver-express-adapter',
          ExpressAdapter,
          [
            expect.objectContaining({
              type: DEPENDENCY.PARAMETER,
              getter: expect.any(Function),
            }),
            instanceOf(EventManager),
            instanceOf(LoggerFactory),
            expect.objectContaining({
              type: DEPENDENCY.PARAMETER,
              getter: expect.any(Function),
            }),
          ],
        );
        const parameterDependency: ParameterDependency = registerServiceSpy.mock
          .calls[0][2]![0] as any;
        const parameters = { [CONFIG_NAME]: 'ok' };
        expect(parameterDependency.getter(parameters)).toEqual('ok');
      });
    });
  });
});
