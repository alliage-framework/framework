/* eslint-disable max-classes-per-file */
import { AbstractController, Get, RouteHandler } from '@alliage/webserver';
import { describe, it, expect } from 'vitest';

import { SkipThrottle, Throttle, getLimits } from '../decorations';

describe('throttler/decorations', () => {
  const configured = { default: { limit: 100, ttl: 60000 }, burst: { limit: 10, ttl: 1000 } };
  const strict = { limit: 3, ttl: 60000 };
  const login = { limit: 5, ttl: 300000 };

  const limitsOf = (controller: AbstractController, path: string) =>
    getLimits(
      controller,
      controller.getRoutes().find((route) => route[1] === path)?.[2] as RouteHandler,
      configured,
    );

  describe('@Throttle', () => {
    it('should replace the limits of the same name and add the others, for an action', () => {
      class Controller extends AbstractController {
        @Get('/limited')
        @Throttle({ default: strict, login })
        limited() {}

        @Get('/plain')
        plain() {}
      }
      const controller = new Controller();

      expect(limitsOf(controller, '/limited')).toEqual({
        default: strict,
        burst: configured.burst,
        login,
      });
      expect(limitsOf(controller, '/plain')).toEqual(configured);
      // Nothing is changed in what was given
      expect(configured.default).toEqual({ limit: 100, ttl: 60000 });
    });

    it('should apply the limits of the controller, then those of the action', () => {
      @Throttle({ default: strict, login })
      class Controller extends AbstractController {
        @Get('/limited')
        @Throttle({ default: { limit: 1, ttl: 1000 } })
        limited() {}

        @Get('/plain')
        plain() {}
      }
      const controller = new Controller();

      expect(limitsOf(controller, '/limited')).toEqual({
        default: { limit: 1, ttl: 1000 },
        burst: configured.burst,
        login,
      });
      expect(limitsOf(controller, '/plain')).toEqual({
        default: strict,
        burst: configured.burst,
        login,
      });
    });

    it.each([
      { default: { limit: 0, ttl: 1000 } },
      { default: { limit: 1 } },
      { default: { limit: 1, ttl: -1 } },
      { default: { limit: 1, ttl: 1000, extra: true } },
    ])('should refuse %o when the class is defined', (limits) => {
      expect(() => Throttle(limits as any)).toThrow();
    });
  });

  describe('@SkipThrottle', () => {
    it('should remove the limits of the given names, or all of them without a name', () => {
      class Controller extends AbstractController {
        @Get('/some')
        @SkipThrottle('default', 'unknown')
        some() {}

        @Get('/all')
        @SkipThrottle()
        all() {}
      }
      const controller = new Controller();

      expect(limitsOf(controller, '/some')).toEqual({ burst: configured.burst });
      expect(limitsOf(controller, '/all')).toEqual({});
    });

    it('should let an action set limits its controller is exempted from', () => {
      @SkipThrottle()
      class Controller extends AbstractController {
        @Get('/limited')
        @Throttle({ login })
        limited() {}

        @Get('/plain')
        plain() {}
      }
      const controller = new Controller();

      expect(limitsOf(controller, '/limited')).toEqual({ login });
      expect(limitsOf(controller, '/plain')).toEqual({});
    });
  });
});
