import { describe, it, expect, vi } from 'vitest';
import { ServiceContainer, allInstancesOf, Constructor, instanceOf, parameter } from '@alliage/di';
import { CONFIG_EVENTS } from '@alliage/config-loader';
import { EventManager } from '@alliage/lifecycle';

import { config } from '../config';
import { AbstractAdapter } from '../adapter';
import { AbstractController } from '../controller';
import { AbstractMiddleware } from '../middleware';
import { WebProcess } from '../process';
import WebserverModule from '..';

vi.mock('@alliage/di', async () => {
  return {
    ...(await vi.importActual('@alliage/di')),
    parameter: (definition: object) => ({ type: 'DEPENDENCY/PARAMETER', definition }),
  };
});

describe('webserver', () => {
  describe('WebserverModule', () => {
    const module = new WebserverModule();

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

        expect(registerServiceSpy).toHaveBeenCalledWith('web-process', WebProcess, [
          parameter(config),
          instanceOf(<Constructor>AbstractAdapter),
          allInstancesOf(<Constructor>AbstractMiddleware),
          allInstancesOf(<Constructor>AbstractController),
          instanceOf(EventManager),
        ]);
      });
    });
  });
});
