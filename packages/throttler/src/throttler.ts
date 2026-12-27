import { STATUS_CODES } from 'http';

import { EventManager } from '@alliage/lifecycle';
import { Logger } from '@alliage/logger';
import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  RouteHandler,
} from '@alliage/webserver';

import { Config } from './config.js';
import { getLimits } from './decorations.js';
import { UnknownThrottlerStorageError } from './errors.js';
import {
  ThrottleUsage,
  ThrottlerLimitExceededEvent,
  ThrottlerPostCheckEvent,
  ThrottlerPreCheckEvent,
} from './events.js';
import { AbstractThrottlerStorage } from './storage/index.js';

/**
 * What the requests that match no route are counted under
 */
export const NOT_FOUND_ROUTE = 'not found';

// Whole seconds, as the headers take them; at least one: "0" would invite to retry at once
const secondsUntil = (time: number) => String(Math.max(1, Math.ceil((time - Date.now()) / 1000)));

/**
 * Counts the requests against the limits of their route, and answers those that exceed one
 */
export class Throttler {
  private storage: AbstractThrottlerStorage;

  constructor(
    private config: Config,
    storages: AbstractThrottlerStorage[],
    private eventManager: EventManager,
    private log: Logger,
  ) {
    const storage = storages.find((candidate) => candidate.getName() === config.storage);
    if (!storage) {
      throw new UnknownThrottlerStorageError(
        config.storage,
        storages.map((candidate) => candidate.getName()),
      );
    }
    this.storage = storage;
    log.debug('Throttler storage selected', { storage: config.storage });
  }

  /**
   * @param controller With the handler, the action the request is for: none for a request
   * that matches no route, which only has the limits of the configuration
   */
  async handle(
    request: AbstractRequest,
    response: AbstractResponse,
    controller?: AbstractController,
    handler?: RouteHandler,
  ) {
    // Answered by a listener that came first
    if (response.isFinished()) {
      return;
    }

    const { throttles } = this.config;
    const [method, path] =
      (controller && controller.getRoutes().find((route) => route[2] === handler)) || [];
    const preCheckEvent = await this.eventManager.emit(
      new ThrottlerPreCheckEvent({
        request,
        response,
        controller,
        handler,
        route: method ? `${method} ${path}` : NOT_FOUND_ROUTE,
        tracker: request.getIP() ?? '',
        // A copy: the event freezes it, and it may be the configuration itself
        limits: {
          ...(controller && handler ? getLimits(controller, handler, throttles) : throttles),
        },
      }),
    );
    const route = preCheckEvent.getRoute();
    const tracker = preCheckEvent.getTracker();

    // Every limit counts the request, whether another one is exceeded or not
    const usages: ThrottleUsage[] = [];
    for (const [name, { limit, ttl }] of Object.entries(preCheckEvent.getLimits())) {
      const window = await this.storage.increment(JSON.stringify([name, route, tracker]), ttl);
      usages.push({ name, limit, hits: window.hits, expiresAt: window.expiresAt });
    }

    // Of the limits that are exceeded, the one that will be for the longest
    const [exceeded] = usages
      .filter((usage) => usage.hits > usage.limit)
      .sort((a, b) => b.expiresAt - a.expiresAt);
    // Otherwise the one the client is the closest to
    const reported: ThrottleUsage | undefined =
      exceeded ?? [...usages].sort((a, b) => a.limit - a.hits - (b.limit - b.hits))[0];
    if (this.config.headers && reported) {
      response
        .setHeader('RateLimit-Limit', String(reported.limit))
        .setHeader('RateLimit-Remaining', String(Math.max(0, reported.limit - reported.hits)))
        .setHeader('RateLimit-Reset', secondsUntil(reported.expiresAt));
    }

    if (!exceeded) {
      await this.eventManager.emit(
        new ThrottlerPostCheckEvent({ request, response, route, tracker, usages }),
      );
      return;
    }

    const limitExceededEvent = await this.eventManager.emit(
      new ThrottlerLimitExceededEvent({
        request,
        response,
        route,
        tracker,
        usage: exceeded,
        status: 429,
        body: STATUS_CODES[429] as string,
      }),
    );
    response
      .setHeader('Retry-After', secondsUntil(exceeded.expiresAt))
      .setStatus(limitExceededEvent.getStatus())
      .setBody(limitExceededEvent.getBody())
      .end();
    // Not the tracker: it is the address of someone
    this.log.debug('Request throttled', {
      throttle: exceeded.name,
      method: request.getMethod(),
      path: request.getPath(),
      status: response.getStatus(),
    });
  }
}
