/* eslint-disable max-classes-per-file */
import { describe, it, expect } from 'vitest';

import { HTTP_METHOD } from '../../network/index.js';
import { AbstractController, RouteHandler } from '../abstract-controller.js';
import { Get } from '../decorations.js';
import { defineRouteMetadata } from '../metadata.js';

describe('webserver/controller/metadata', () => {
  describe('defineRouteMetadata', () => {
    const roles = defineRouteMetadata<string>();
    const Role = roles.decorate;

    // What a route is registered with, and what the events of a request carry
    const handlerOf = (controller: AbstractController, path: string) =>
      controller.getRoutes().find((route) => route[1] === path)?.[2] as RouteHandler;

    it('should give the values of an action, in the order the decorators are written in', () => {
      class Controller extends AbstractController {
        @Role('first')
        @Get('/decorated')
        @Role('second')
        decorated() {}

        @Get('/bare')
        bare() {}
      }
      const controller = new Controller();

      expect(roles.get(controller, handlerOf(controller, '/decorated'))).toEqual([
        'first',
        'second',
      ]);
      expect(roles.get(controller, handlerOf(controller, '/bare'))).toEqual([]);
    });

    it('should give the values of the controller before those of the action', () => {
      @Role('class-first')
      @Role('class-second')
      class Controller extends AbstractController {
        @Get('/decorated')
        @Role('action')
        decorated() {}

        @Get('/bare')
        bare() {}
      }
      const controller = new Controller();

      expect(roles.get(controller, handlerOf(controller, '/decorated'))).toEqual([
        'class-first',
        'class-second',
        'action',
      ]);
      expect(roles.get(controller, handlerOf(controller, '/bare'))).toEqual([
        'class-first',
        'class-second',
      ]);
    });

    it('should give the values of the classes a controller extends, the furthest first', () => {
      @Role('base')
      class BaseController extends AbstractController {
        @Get('/inherited')
        @Role('inherited-action')
        inherited() {}
      }
      // What a decorator returning a subclass does, @Service among them
      const wrap = <C extends abstract new (...args: any[]) => object>(target: C) => {
        abstract class Wrapper extends target {}
        return Wrapper;
      };

      @Role('above-the-wrapper')
      @wrap
      @Role('under-the-wrapper')
      class Controller extends BaseController {}
      const controller = new Controller();

      expect(roles.get(controller, handlerOf(controller, '/inherited'))).toEqual([
        'base',
        'under-the-wrapper',
        'above-the-wrapper',
        'inherited-action',
      ]);
    });

    it('should give the values of an action that is a property of its controller, in the order they are written in', () => {
      // What registers a function as a route and gives it back, as `implement` of the REST API
      const route = (controller: AbstractController, path: string, handler: RouteHandler) => {
        controller.addRoute(HTTP_METHOD.GET, path, handler);
        return handler;
      };

      @Role('class')
      class Controller extends AbstractController {
        @Role('first')
        @Role('second')
        decorated = route(this, '/decorated', () => 'decorated');

        bare = route(this, '/bare', () => 'bare');
      }
      const [controller, other] = [new Controller(), new Controller()];

      expect(roles.get(controller, handlerOf(controller, '/decorated'))).toEqual([
        'class',
        'first',
        'second',
      ]);
      expect(roles.get(controller, handlerOf(controller, '/bare'))).toEqual(['class']);
      // The property still holds its function, and each instance its own values
      expect(controller.decorated()).toEqual('decorated');
      expect(roles.get(other, handlerOf(other, '/decorated'))).toEqual(['class', 'first', 'second']);
    });

    it('should find the values of a method another decorator replaced', () => {
      const replace = (method: (...args: any[]) => unknown) =>
        function replaced(this: unknown, ...args: unknown[]) {
          return method.apply(this, args);
        };

      class Controller extends AbstractController {
        @replace
        @Get('/replaced')
        @Role('kept')
        replaced() {}
      }
      const controller = new Controller();

      expect(roles.get(controller, handlerOf(controller, '/replaced'))).toEqual(['kept']);
    });

    it('should not repeat the values when a controller is instantiated several times', () => {
      class Controller extends AbstractController {
        @Get('/decorated')
        @Role('once')
        decorated() {}
      }
      const [first, second] = [new Controller(), new Controller()];

      expect(roles.get(first, handlerOf(first, '/decorated'))).toEqual(['once']);
      expect(roles.get(second, handlerOf(second, '/decorated'))).toEqual(['once']);
    });

    it('should keep the values of each definition apart', () => {
      const flags = defineRouteMetadata<boolean>();

      @flags.decorate(true)
      class Controller extends AbstractController {
        @Get('/decorated')
        @Role('role')
        decorated() {}
      }
      const controller = new Controller();
      const handler = handlerOf(controller, '/decorated');

      expect(flags.get(controller, handler)).toEqual([true]);
      expect(roles.get(controller, handler)).toEqual(['role']);
    });

    it('should give nothing for a handler that is not an action of the controller', () => {
      @Role('class')
      class Controller extends AbstractController {}

      expect(roles.get(new Controller(), () => {})).toEqual(['class']);
      expect(roles.get(new (class extends AbstractController {})(), () => {})).toEqual([]);
    });
  });
});
