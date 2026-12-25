import { RequestListener } from 'http';

import { AbstractRequest } from '../network/request.js';
import { AbstractResponse } from '../network/response.js';
import { HTTP_METHOD } from '../network/http.js';

export enum REQUEST_PHASE {
  PRE_CONTROLLER = 'PRE_CONTROLLER',
  POST_CONTROLLER = 'POST_CONTROLLER',
}

export type ServerOptions = {
  port: number;
  host?: string;
} & (
  | {
      isSecured: true;
      privateKey: string;
      certificate: string;
    }
  | {
      isSecured?: false;
    }
);

/**
 * Runs a request through the events, the middlewares and the action, and ends the response.
 * Never rejects
 */
export type RequestHandler = (request: AbstractRequest, response: AbstractResponse) => Promise<void>;

export interface AdapterRoute {
  method: HTTP_METHOD;
  /**
   * Literal segments and `:name` parameters (`/items/:id`), which end up in
   * `request.getParams()`. Anything else is the engine's own syntax
   */
  path: string;
  handle: RequestHandler;
}

export interface RequestListenerParameters {
  /**
   * In the order they were registered: when several match a request, the first one gets it
   */
  routes: AdapterRoute[];
  /**
   * Gets the requests that no route matches
   */
  fallback: RequestHandler;
}

export abstract class AbstractAdapter {
  /**
   * Returns adapter's name, which must not change from a version of the engine to another
   */
  abstract getName(): string;

  /**
   * Builds what the HTTP server calls for each request. Each request must be given exactly
   * once to the handler of the route it matches, or to the fallback, with a request and a
   * response created for it
   * @param parameters
   */
  abstract createRequestListener(
    parameters: RequestListenerParameters,
  ): RequestListener | Promise<RequestListener>;
}
