/* eslint-disable max-classes-per-file */
import { AbstractController, Get, RouteHandler } from '@alliage/webserver';
import { describe, it, expect } from 'vitest';

import { Guard, getGuards } from '../decorations';
import { AbstractGuard } from '../guard';

describe('guard/decorations', () => {
  class FirstGuard extends AbstractGuard {
    canActivate = () => true;
  }
  class SecondGuard extends AbstractGuard {
    canActivate = () => true;
  }
  class ThirdGuard extends AbstractGuard {
    canActivate = () => true;
  }

  const handlerOf = (controller: AbstractController, path: string) =>
    controller.getRoutes().find((route) => route[1] === path)?.[2] as RouteHandler;

  describe('@Guard / getGuards', () => {
    it('should give the guards of an action, in the order they are given in', () => {
      class Controller extends AbstractController {
        @Get('/guarded')
        @Guard(FirstGuard, SecondGuard)
        guarded() {}

        @Get('/open')
        open() {}
      }
      const controller = new Controller();

      expect(getGuards(controller, handlerOf(controller, '/guarded'))).toEqual([
        FirstGuard,
        SecondGuard,
      ]);
      expect(getGuards(controller, handlerOf(controller, '/open'))).toEqual([]);
    });

    it('should give the guards of the controller before those of the action, each one once', () => {
      @Guard(FirstGuard)
      class Controller extends AbstractController {
        @Get('/guarded')
        @Guard(SecondGuard)
        @Guard(FirstGuard, ThirdGuard)
        guarded() {}

        @Get('/other')
        other() {}
      }
      const controller = new Controller();

      expect(getGuards(controller, handlerOf(controller, '/guarded'))).toEqual([
        FirstGuard,
        SecondGuard,
        ThirdGuard,
      ]);
      expect(getGuards(controller, handlerOf(controller, '/other'))).toEqual([FirstGuard]);
    });
  });
});
