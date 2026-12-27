import { defineEvent } from '@alliage/lifecycle';
import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  RouteHandler,
} from '@alliage/webserver';

import { Limits } from './config.js';

/**
 * Where a client stands against one limit
 */
export interface ThrottleUsage {
  /**
   * Name of the limit
   */
  name: string;
  limit: number;
  /**
   * Number of requests counted in the current window, this one included
   */
  hits: number;
  /**
   * When the current window ends, in milliseconds since the epoch
   */
  expiresAt: number;
}

export interface ThrottlerPreCheckEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  /**
   * `undefined`, as the handler, for a request that matches no route
   */
  controller: AbstractController | undefined;
  handler: RouteHandler | undefined;
  /**
   * What is counted together: the method and the path of the route by default
   */
  route: string;
  /**
   * Who is counted: the IP address of the client by default
   */
  tracker: string;
  limits: Limits;
}

export class ThrottlerPreCheckEvent extends defineEvent<ThrottlerPreCheckEventPayload>()(
  '@throttler/THROTTLER_EVENTS/PRE_CHECK',
  { writable: ['route', 'tracker', 'limits'], frozen: ['limits'] },
) {}

export interface ThrottlerPostCheckEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  route: string;
  tracker: string;
  usages: ThrottleUsage[];
}

export class ThrottlerPostCheckEvent extends defineEvent<ThrottlerPostCheckEventPayload>()(
  '@throttler/THROTTLER_EVENTS/POST_CHECK',
  { frozen: ['usages'] },
) {}

export interface ThrottlerLimitExceededEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  route: string;
  tracker: string;
  /**
   * The limit that was exceeded
   */
  usage: ThrottleUsage;
  status: number;
  body: string | Buffer | object;
}

export class ThrottlerLimitExceededEvent extends defineEvent<ThrottlerLimitExceededEventPayload>()(
  '@throttler/THROTTLER_EVENTS/LIMIT_EXCEEDED',
  { writable: ['status', 'body'], frozen: ['usage'] },
) {}
