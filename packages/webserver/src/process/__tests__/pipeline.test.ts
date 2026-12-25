/* eslint-disable max-classes-per-file */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventManager } from '@alliage/lifecycle';

import { createRequestHandlers } from '../pipeline.js';
import {
  AdapterNotFoundEvent,
  AdapterPostControllerEvent,
  AdapterPostRequestEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  REQUEST_PHASE,
} from '../../adapter/index.js';
import { AbstractController } from '../../controller/index.js';
import { AbstractMiddleware, Context } from '../../middleware/index.js';
import { HTTP_METHOD } from '../../network/index.js';
import { createExchange } from '../../network/__tests__/fixtures.js';

describe('webserver/process/pipeline', () => {
  describe('createRequestHandlers', () => {
    // Everything that happens to a request, in order
    let calls: string[];
    let eventManager: EventManager;
    let exchange: ReturnType<typeof createExchange>;
    let consoleError: ReturnType<typeof vi.spyOn>;

    class Controller extends AbstractController {
      action = vi.fn((..._args: unknown[]): unknown => {
        calls.push('action');
        return 'returned';
      });

      constructor() {
        super();
        this.addRoute(HTTP_METHOD.GET, '/items/:id', this.action);
        this.addRoute(HTTP_METHOD.POST, '/items', this.action);
      }
    }

    function createMiddleware(
      name: string,
      phase: REQUEST_PHASE,
      { handlesErrors = false, apply = (_context: Context, _error?: Error) => {} } = {},
    ) {
      return new (class extends AbstractMiddleware {
        getRequestPhase = () => phase;

        handlesErrors = () => handlesErrors;

        apply(context: Context, error?: Error) {
          calls.push(error ? `${name}(${error.message})` : name);
          return apply(context, error);
        }
      })();
    }

    function createHandlers(middlewares: AbstractMiddleware[] = [], controller = new Controller()) {
      return {
        controller,
        ...createRequestHandlers({
          controllers: [controller],
          middlewares,
          eventManager,
          adapter: 'test-adapter',
        }),
      };
    }

    beforeEach(() => {
      calls = [];
      exchange = createExchange();
      eventManager = new EventManager();
      [
        AdapterPreRequestEvent,
        AdapterPreControllerEvent,
        AdapterPostControllerEvent,
        AdapterNotFoundEvent,
        AdapterPostRequestEvent,
      ].forEach((event) =>
        eventManager.on(event, (e: { getType(): string }) => {
          calls.push(e.getType().split('/').pop() as string);
        }),
      );
      exchange.nativeResponse.end.mockImplementation(() => {
        calls.push('end');
        exchange.nativeResponse.headersSent = true;
        exchange.nativeResponse.writableEnded = true;
      });
      consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      consoleError.mockRestore();
    });

    const middlewares = () => [
      createMiddleware('pre', REQUEST_PHASE.PRE_CONTROLLER),
      createMiddleware('post', REQUEST_PHASE.POST_CONTROLLER),
      createMiddleware('pre-error', REQUEST_PHASE.PRE_CONTROLLER, { handlesErrors: true }),
      createMiddleware('post-error', REQUEST_PHASE.POST_CONTROLLER, { handlesErrors: true }),
      createMiddleware('pre-2', REQUEST_PHASE.PRE_CONTROLLER),
      createMiddleware('post-2', REQUEST_PHASE.POST_CONTROLLER),
    ];

    it('should create one route per route of the controllers, in their order', () => {
      const { routes } = createHandlers();

      expect(routes).toEqual([
        { method: 'GET', path: '/items/:id', handle: expect.any(Function) },
        { method: 'POST', path: '/items', handle: expect.any(Function) },
      ]);
    });

    describe('request matching a route', () => {
      it('should apply the middlewares and emit the events around the action, then end the response', async () => {
        const { routes } = createHandlers(middlewares());

        await routes[0].handle(exchange.request, exchange.response);

        expect(calls).toEqual([
          'PRE_REQUEST',
          'pre',
          'pre-2',
          'PRE_CONTROLLER',
          'action',
          'POST_CONTROLLER',
          'post',
          'post-2',
          'end',
          'POST_REQUEST',
        ]);
        expect(consoleError).not.toHaveBeenCalled();
      });

      it('should give the request, the response and the name of the adapter to everything', async () => {
        const { request, response } = exchange;
        const events: any[] = [];
        const contexts: Context[] = [];
        [AdapterPreRequestEvent, AdapterPreControllerEvent, AdapterPostControllerEvent].forEach(
          (event) => eventManager.on(event, (e: unknown) => events.push(e)),
        );
        eventManager.on(AdapterPostRequestEvent, (e) => events.push(e));
        const { routes, controller } = createHandlers([
          createMiddleware('pre', REQUEST_PHASE.PRE_CONTROLLER, {
            apply: (context) => {
              contexts.push(context);
            },
          }),
        ]);

        await routes[0].handle(request, response);

        expect(contexts[0].getRequest()).toBe(request);
        expect(contexts[0].getResponse()).toBe(response);
        expect(contexts[0].getAdapter()).toEqual('test-adapter');
        events.forEach((event) => {
          expect(event.getRequest()).toBe(request);
          expect(event.getResponse()).toBe(response);
          expect(event.getAdapter()).toEqual('test-adapter');
        });
        const [, preControllerEvent, postControllerEvent] = events;
        expect(preControllerEvent.getController()).toBe(controller);
        expect(preControllerEvent.getHandler()).toBe(controller.action);
        expect(preControllerEvent.getArguments()).toEqual([request, response, 'test-adapter']);
        expect(postControllerEvent.getController()).toBe(controller);
        expect(postControllerEvent.getHandler()).toBe(controller.action);
        expect(postControllerEvent.getReturnedValue()).toEqual('returned');
        expect(controller.action).toHaveBeenCalledWith(request, response, 'test-adapter');
        expect(controller.action.mock.contexts[0]).toBe(controller);
      });

      it('should call the action with the arguments a listener of PRE_CONTROLLER set', async () => {
        eventManager.on(AdapterPreControllerEvent, (event) => {
          event.setArguments(['input', ...event.getArguments()]);
        });
        const { routes, controller } = createHandlers();

        await routes[0].handle(exchange.request, exchange.response);

        expect(controller.action).toHaveBeenCalledWith(
          'input',
          exchange.request,
          exchange.response,
          'test-adapter',
        );
      });

      it('should send the body that was set when it ends the response', async () => {
        const { routes, controller } = createHandlers();
        controller.action.mockImplementation(() => {
          exchange.response.setBody({ name: 'foo' });
        });

        await routes[0].handle(exchange.request, exchange.response);

        expect(exchange.response.sent).toEqual([{ name: 'foo' }]);
        expect(exchange.response.getStatus()).toEqual(200);
      });
    });

    describe('request matching no route', () => {
      it('should answer with a 404 and emit NOT_FOUND instead of running an action', async () => {
        const { fallback, controller } = createHandlers(middlewares());

        await fallback(exchange.request, exchange.response);

        // The response is finished: the POST_CONTROLLER middlewares are not applied
        expect(calls).toEqual(['PRE_REQUEST', 'pre', 'pre-2', 'NOT_FOUND', 'end', 'POST_REQUEST']);
        expect(controller.action).not.toHaveBeenCalled();
        expect(exchange.response.getStatus()).toEqual(404);
        expect(exchange.response.sent).toEqual(['Not found']);
      });

      it('should let a listener of NOT_FOUND change the response', async () => {
        eventManager.on(AdapterNotFoundEvent, (event) => {
          expect(event.getRequest()).toBe(exchange.request);
          expect(event.getAdapter()).toEqual('test-adapter');
          event.getResponse().setBody({ error: 'Nothing here' });
        });
        const { fallback } = createHandlers();

        await fallback(exchange.request, exchange.response);

        expect(exchange.response.getStatus()).toEqual(404);
        expect(exchange.response.sent).toEqual([{ error: 'Nothing here' }]);
      });
    });

    describe('finished response', () => {
      it.each(['a route', 'no route'])(
        'should skip everything but POST_REQUEST once a listener of PRE_REQUEST answered, for a request matching %s',
        async (matching) => {
          eventManager.on(AdapterPreRequestEvent, (event) => {
            event.getResponse().setStatus(204).end();
          });
          const { routes, fallback } = createHandlers(middlewares());

          await (matching === 'a route' ? routes[0].handle : fallback)(
            exchange.request,
            exchange.response,
          );

          expect(calls).toEqual(['PRE_REQUEST', 'end', 'POST_REQUEST']);
          // Not the 404 of a request that matched no route
          expect(exchange.response.getStatus()).toEqual(204);
        },
      );

      it('should skip the action and what follows once a middleware answered', async () => {
        const { routes } = createHandlers([
          createMiddleware('guard', REQUEST_PHASE.PRE_CONTROLLER, {
            apply: (context) => context.getResponse().setStatus(401).end(),
          }),
          ...middlewares(),
        ]);

        await routes[0].handle(exchange.request, exchange.response);

        expect(calls).toEqual(['PRE_REQUEST', 'guard', 'end', 'POST_REQUEST']);
      });
    });

    describe('errors', () => {
      const fail = (message: string) => () => {
        throw new Error(message);
      };

      it('should give the error of an action to the error middlewares only, until one returns', async () => {
        const { routes, controller } = createHandlers(middlewares());
        controller.action.mockImplementation(fail('action error'));

        await routes[0].handle(exchange.request, exchange.response);

        expect(calls).toEqual([
          'PRE_REQUEST',
          'pre',
          'pre-2',
          'PRE_CONTROLLER',
          // "post" is skipped, "post-error" handles the error, "post-2" is applied as usual
          'post-error(action error)',
          'post-2',
          'end',
          'POST_REQUEST',
        ]);
        expect(consoleError).not.toHaveBeenCalled();
        expect(exchange.response.getStatus()).toEqual(200);
      });

      it('should give the error of a middleware or of a listener to the error middlewares', async () => {
        eventManager.on(AdapterPreRequestEvent, fail('listener error'));
        const { routes } = createHandlers([
          createMiddleware('pre-error', REQUEST_PHASE.PRE_CONTROLLER, { handlesErrors: true }),
          createMiddleware('pre', REQUEST_PHASE.PRE_CONTROLLER, { apply: fail('middleware error') }),
          createMiddleware('post-error', REQUEST_PHASE.POST_CONTROLLER, { handlesErrors: true }),
        ]);

        await routes[0].handle(exchange.request, exchange.response);

        expect(calls).toEqual([
          'PRE_REQUEST',
          'pre-error(listener error)',
          'pre',
          'post-error(middleware error)',
          'end',
          'POST_REQUEST',
        ]);
      });

      it('should give the error of an error middleware to the next one', async () => {
        const { fallback } = createHandlers([
          createMiddleware('pre', REQUEST_PHASE.PRE_CONTROLLER, { apply: fail('first') }),
          createMiddleware('post-error', REQUEST_PHASE.POST_CONTROLLER, {
            handlesErrors: true,
            apply: fail('second'),
          }),
          createMiddleware('post-error-2', REQUEST_PHASE.POST_CONTROLLER, { handlesErrors: true }),
        ]);

        await fallback(exchange.request, exchange.response);

        expect(calls).toEqual([
          'PRE_REQUEST',
          'pre',
          'post-error(first)',
          'post-error-2(second)',
          'end',
          'POST_REQUEST',
        ]);
      });

      it.each([
        ['an error', new Error('internal detail'), 500, 'Internal Server Error'],
        ['an error calling for a status', Object.assign(new Error(), { status: 413 }), 413, 'Payload Too Large'],
        ['an error with a status that is not an error', Object.assign(new Error(), { status: 200 }), 500, 'Internal Server Error'],
        ['an error with a status that is not one', Object.assign(new Error(), { status: 404.5 }), 500, 'Internal Server Error'],
        ['nothing', undefined, 500, 'Internal Server Error'],
      ])(
        'should log and answer by itself when nobody handles %s',
        async (_title, error, status, body) => {
          const { routes, controller } = createHandlers([
            createMiddleware('post', REQUEST_PHASE.POST_CONTROLLER),
          ]);
          controller.action.mockImplementation(() => {
            exchange.response.setBody({ secret: true });
            throw error;
          });

          await routes[0].handle(exchange.request, exchange.response);

          expect(consoleError).toHaveBeenCalledWith(error);
          expect(exchange.response.getStatus()).toEqual(status);
          expect(exchange.response.sent).toEqual([body]);
          expect(calls.slice(-2)).toEqual(['end', 'POST_REQUEST']);
        },
      );

      it('should only log an unhandled error when the response has already started', async () => {
        const error = new Error('too late');
        const { routes, controller } = createHandlers();
        controller.action.mockImplementation(() => {
          exchange.nativeResponse.headersSent = true;
          throw error;
        });

        await routes[0].handle(exchange.request, exchange.response);

        expect(consoleError).toHaveBeenCalledWith(error);
        expect(exchange.response.getStatus()).toEqual(200);
        expect(exchange.response.sent).toEqual([]);
        expect(calls.slice(-2)).toEqual(['end', 'POST_REQUEST']);
      });

      it('should log and end the response when its body cannot be sent', async () => {
        const error = new Error('not serializable');
        const { routes, controller } = createHandlers();
        controller.action.mockImplementation(() => {
          exchange.response.setBody('body');
        });
        vi.spyOn(exchange.response as any, 'sendBody').mockImplementation(fail(error.message));

        await routes[0].handle(exchange.request, exchange.response);

        expect(consoleError).toHaveBeenCalledWith(error);
        expect(exchange.response.getStatus()).toEqual(500);
        expect(exchange.nativeResponse.end).toHaveBeenCalledTimes(1);
      });

      it('should log the error of a listener of POST_REQUEST', async () => {
        const error = new Error('listener error');
        eventManager.on(AdapterPostRequestEvent, fail(error.message));
        const { routes } = createHandlers();

        await routes[0].handle(exchange.request, exchange.response);

        expect(consoleError).toHaveBeenCalledWith(error);
        // The response was sent as it was
        expect(exchange.response.getStatus()).toEqual(200);
      });
    });
  });
});
