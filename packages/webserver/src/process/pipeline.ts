import { STATUS_CODES } from 'http';

import { EventManager } from '@alliage/lifecycle';

import {
  AdapterNotFoundEvent,
  AdapterPostControllerEvent,
  AdapterPostRequestEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  REQUEST_PHASE,
  RequestHandler,
  RequestListenerParameters,
} from '../adapter/index.js';
import { AbstractController } from '../controller/index.js';
import { AbstractMiddleware, Context } from '../middleware/index.js';
import { AbstractRequest, AbstractResponse } from '../network/index.js';

interface PipelineParameters {
  controllers: AbstractController[];
  /**
   * In the order they must be applied
   */
  middlewares: AbstractMiddleware[];
  eventManager: EventManager;
  adapter: string;
}

type Run = (request: AbstractRequest, response: AbstractResponse, error?: unknown) => unknown;

interface Step {
  run: Run;
  handlesErrors: boolean;
}

const step = (run: Run, handlesErrors = false): Step => ({ run, handlesErrors });

/**
 * Tells the client that the request failed, and nothing of the error: it is only logged
 */
function answerError(error: unknown, response: AbstractResponse) {
  console.error(error);
  if (!response.headersAreSent()) {
    // The errors of the HTTP libraries (http-errors, body-parser...) say which status they call for
    const status = (error as { status?: unknown } | undefined)?.status as number;
    const code = Number.isInteger(status) && status >= 400 && status < 600 ? status : 500;
    response.setStatus(code).setBody(STATUS_CODES[code] as string);
  }
}

/**
 * Builds what an adapter gives the requests to: the same pipeline for every adapter.
 *
 * PRE_REQUEST, the PRE_CONTROLLER middlewares, the action between PRE_CONTROLLER and
 * POST_CONTROLLER (NOT_FOUND when no route matched), the POST_CONTROLLER middlewares, then
 * the response is ended and POST_REQUEST emitted.
 */
export function createRequestHandlers({
  controllers,
  middlewares,
  eventManager,
  adapter,
}: PipelineParameters): RequestListenerParameters {
  const middlewaresOf = (phase: REQUEST_PHASE) =>
    middlewares
      .filter((middleware) => middleware.getRequestPhase() === phase)
      .map((middleware) =>
        step(
          (request, response, error) =>
            middleware.apply(new Context(request, response, adapter), error as Error),
          middleware.handlesErrors(),
        ),
      );
  const preControllerMiddlewares = middlewaresOf(REQUEST_PHASE.PRE_CONTROLLER);
  const postControllerMiddlewares = middlewaresOf(REQUEST_PHASE.POST_CONTROLLER);

  const createHandler = (action: Run): RequestHandler => {
    const steps = [
      step((request, response) =>
        eventManager.emit(new AdapterPreRequestEvent({ request, response, adapter })),
      ),
      ...preControllerMiddlewares,
      step(action),
      ...postControllerMiddlewares,
    ];

    return async (request, response) => {
      let failed = false;
      let error: unknown;
      for (const { run, handlesErrors } of steps) {
        // Whoever finished the response answered the request: nothing is left to do
        if (response.isFinished()) {
          break;
        }
        // After an error, only the error middlewares are applied, until one of them returns
        if (handlesErrors === failed) {
          try {
            await run(request, response, error);
            failed = false;
            error = undefined;
          } catch (e) {
            failed = true;
            error = e;
          }
        }
      }

      try {
        if (failed) {
          answerError(error, response);
        }
        response.end();
        await eventManager.emit(new AdapterPostRequestEvent({ request, response, adapter }));
      } catch (e) {
        // The body could not be sent, or a listener of POST_REQUEST threw
        console.error(e);
        if (!response.headersAreSent()) {
          response.setStatus(500);
        }
        response.getNativeResponse().end();
      }
    };
  };

  return {
    routes: controllers.flatMap((controller) =>
      controller.getRoutes().map(([method, path, handler]) => ({
        method,
        path,
        handle: createHandler(async (request, response) => {
          const preControllerEvent = await eventManager.emit(
            new AdapterPreControllerEvent({
              controller,
              handler,
              request,
              response,
              arguments: [request, response, adapter],
              adapter,
            }),
          );
          const returnedValue = await handler.call(
            controller,
            ...preControllerEvent.getArguments(),
          );
          await eventManager.emit(
            new AdapterPostControllerEvent({
              controller,
              handler,
              request,
              response,
              returnedValue,
              adapter,
            }),
          );
        }),
      })),
    ),
    fallback: createHandler(async (request, response) => {
      response.setStatus(404).setBody('Not found');
      await eventManager.emit(new AdapterNotFoundEvent({ request, response, adapter }));
      response.end();
    }),
  };
}
