import { describe, it, expect, vi } from 'vitest';
import { ServiceContainer, allInstancesOf, Constructor, instanceOf, parameter } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';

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

        expect(registerServiceSpy).toHaveBeenCalledWith('web-process', WebProcess, [
          parameter(config),
          instanceOf(<Constructor>AbstractAdapter),
          allInstancesOf(<Constructor>AbstractMiddleware),
          allInstancesOf(<Constructor>AbstractController),
          instanceOf(EventManager),
          expect.objectContaining({ type: 'DEPENDENCY/DERIVED', source: instanceOf(LoggerFactory) }),
          instanceOf(LoggerFactory),
        ]);
        // Its own logger, under the scope of the module
        const [, , dependencies] = registerServiceSpy.mock.calls[0];
        expect(
          (dependencies!.at(-2) as any).derive(new LoggerFactory()).getScope(),
        ).toEqual('webserver');
      });
    });
  });
});
