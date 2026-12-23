import { describe, it, expect, vi } from 'vitest';
import { DEPENDENCY, instanceOf, ParameterDependency, ServiceContainer } from '@alliage/di';
import { CONFIG_EVENTS } from '@alliage/config-loader';
import { EventManager } from '@alliage/lifecycle';

import { config, CONFIG_NAME } from '../config.js';
import WebserverExpressModule from '../index.js';
import { ExpressAdapter } from '../adapter/index.js';

describe('webserver-express', () => {
  describe('WebserverExpressModule', () => {
    const module = new WebserverExpressModule();

    describe('#getEventHandlers', () => {
      it('should listen to CONFIG_EVENTS.LOAD events', () => {
        expect(module.getEventHandlers()).toEqual({
          [CONFIG_EVENTS.LOAD]: config.eventHandlers[CONFIG_EVENTS.LOAD],
        });
      });
    });

    describe('#registerServices', () => {
      it('should register the web process', () => {
        const serviceContainer = new ServiceContainer();
        const registerServiceSpy = vi.spyOn(serviceContainer, 'registerService');

        module.provides.forEach((definition) => serviceContainer.register(definition));

        expect(registerServiceSpy).toHaveBeenCalledWith(
          'webserver-express-adapter',
          ExpressAdapter,
          [
            expect.objectContaining({
              type: DEPENDENCY.PARAMETER,
              getter: expect.any(Function),
            }),
            instanceOf(EventManager),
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
