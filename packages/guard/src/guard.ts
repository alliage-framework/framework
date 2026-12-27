import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  RouteHandler,
} from '@alliage/webserver';

/**
 * The request a guard decides about, and the action it targets
 */
export interface GuardContext {
  request: AbstractRequest;
  response: AbstractResponse;
  controller: AbstractController;
  handler: RouteHandler;
  adapter: string;
}

/**
 * How a guard refuses a request with something else than a `403 Forbidden`
 */
export interface Denial {
  status: number;
  /**
   * The standard text of the status by default
   */
  body?: string | Buffer | object;
}

/**
 * Decides whether a request may reach the action it targets. A guard is a service extending
 * this class; it applies to the actions and the controllers decorated with `@Guard`, or to
 * every action when it is global.
 */
export abstract class AbstractGuard {
  /**
   * A global guard applies to every action, without `@Guard`
   */
  isGlobal = (): boolean => false;

  /**
   * `true` lets the request through. Anything else refuses it: with a `403 Forbidden`, or
   * with the status and the body of the denial that is returned
   */
  abstract canActivate(context: GuardContext): Promise<boolean | Denial> | boolean | Denial;
}
