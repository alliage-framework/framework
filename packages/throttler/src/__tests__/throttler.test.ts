/* eslint-disable max-classes-per-file */
import { EventManager } from '@alliage/lifecycle';
import { AbstractController, Get, RouteHandler } from '@alliage/webserver';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { SkipThrottle, Throttle } from '../decorations';
import { UnknownThrottlerStorageError } from '../errors';
import {
  ThrottlerLimitExceededEvent,
  ThrottlerPostCheckEvent,
  ThrottlerPreCheckEvent,
} from '../events';
import { AbstractThrottlerStorage, MemoryThrottlerStorage } from '../storage';
import { NOT_FOUND_ROUTE, Throttler } from '../throttler';

describe('throttler/throttler', () => {
  describe('Throttler', () => {
    const NOW = 1700000000000;

    class Controller extends AbstractController {
      @Get('/items/:id')
      show() {}

      @Get('/login')
      @Throttle({ login: { limit: 1, ttl: 300000 } })
      login() {}

      @Get('/health')
      @SkipThrottle()
      health() {}
    }
    class OtherStorage extends AbstractThrottlerStorage {
      getName = () => 'other';

      increment = vi.fn(async () => ({ hits: 1, expiresAt: NOW + 1000 }));
    }

    const log = { debug: vi.fn() };
    let controller: Controller;
    let eventManager: EventManager;
    let memoryStorage: MemoryThrottlerStorage;
    let otherStorage: OtherStorage;
    // The events emitted, in order
    let events: any[];
    let headers: Record<string, string>;
    let ip: string | undefined;
    let response: any;
    const request: any = {
      getIP: () => ip,
      getMethod: () => 'GET',
      getPath: () => '/items/42',
    };

    const createThrottler = (config: Record<string, unknown> = {}) =>
      new Throttler(
        {
          storage: 'memory',
          headers: true,
          throttles: { default: { limit: 2, ttl: 60000 } },
          ...config,
        } as any,
        [memoryStorage, otherStorage],
        eventManager,
        log as any,
      );
    const handlerOf = (path: string) =>
      controller.getRoutes().find((route) => route[1] === path)?.[2] as RouteHandler;
    const handle = (throttler: Throttler, path?: string) =>
      path
        ? throttler.handle(request, response, controller, handlerOf(path))
        : throttler.handle(request, response);
    const emitted = () => events.map((event) => event.getType().split('/').pop());

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
      log.debug.mockClear();
      controller = new Controller();
      eventManager = new EventManager();
      memoryStorage = new MemoryThrottlerStorage();
      otherStorage = new OtherStorage();
      events = [];
      [ThrottlerPreCheckEvent, ThrottlerPostCheckEvent, ThrottlerLimitExceededEvent].forEach(
        (event) => eventManager.on(event, (e: unknown) => void events.push(e)),
      );
      headers = {};
      ip = '10.0.0.1';
      response = {
        finished: false,
        status: 200,
        body: undefined,
        isFinished: () => response.finished,
        getStatus: () => response.status,
        setHeader: vi.fn((name: string, value: string) => {
          headers[name] = value;
          return response;
        }),
        setStatus: vi.fn((status: number) => {
          response.status = status;
          return response;
        }),
        setBody: vi.fn((body: unknown) => {
          response.body = body;
          return response;
        }),
        end: vi.fn(() => {
          response.finished = true;
        }),
      };
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe('#constructor', () => {
      it('should use the storage the configuration names', async () => {
        await handle(createThrottler({ storage: 'other' }), '/items/:id');

        expect(otherStorage.increment).toHaveBeenCalledTimes(1);
        expect(log.debug).toHaveBeenCalledWith('Throttler storage selected', { storage: 'other' });
      });

      it('should fail when no storage has the name of the configuration', () => {
        expect(() => createThrottler({ storage: 'redis' })).toThrow(UnknownThrottlerStorageError);
        expect(() => createThrottler({ storage: 'redis' })).toThrow(
          'Unknown throttler storage "redis". Available storages: memory, other. Please check the "storage" option of "config/throttler.yaml"',
        );
      });
    });

    describe('#handle', () => {
      it('should count a request against the limits of the configuration and let it through', async () => {
        await handle(createThrottler(), '/items/:id');

        expect(emitted()).toEqual(['PRE_CHECK', 'POST_CHECK']);
        expect(response.end).not.toHaveBeenCalled();
        expect(headers).toEqual({
          'RateLimit-Limit': '2',
          'RateLimit-Remaining': '1',
          'RateLimit-Reset': '60',
        });

        const [preCheckEvent, postCheckEvent] = events;
        expect(preCheckEvent.getRequest()).toBe(request);
        expect(preCheckEvent.getResponse()).toBe(response);
        expect(preCheckEvent.getController()).toBe(controller);
        expect(preCheckEvent.getHandler()).toBe(handlerOf('/items/:id'));
        expect(preCheckEvent.getRoute()).toEqual('GET /items/:id');
        expect(preCheckEvent.getTracker()).toEqual('10.0.0.1');
        expect(preCheckEvent.getLimits()).toEqual({ default: { limit: 2, ttl: 60000 } });
        expect(postCheckEvent.getRequest()).toBe(request);
        expect(postCheckEvent.getResponse()).toBe(response);
        expect(postCheckEvent.getRoute()).toEqual('GET /items/:id');
        expect(postCheckEvent.getTracker()).toEqual('10.0.0.1');
        expect(postCheckEvent.getUsages()).toEqual([
          { name: 'default', limit: 2, hits: 1, expiresAt: NOW + 60000 },
        ]);
      });

      it('should answer with a 429 the request that exceeds a limit, until its window ends', async () => {
        const throttler = createThrottler();
        await handle(throttler, '/items/:id');
        await handle(throttler, '/items/:id');
        expect(headers['RateLimit-Remaining']).toEqual('0');
        expect(response.end).not.toHaveBeenCalled();

        vi.advanceTimersByTime(15500);
        events = [];
        await handle(throttler, '/items/:id');

        expect(emitted()).toEqual(['PRE_CHECK', 'LIMIT_EXCEEDED']);
        expect(response.status).toBe(429);
        expect(response.body).toEqual('Too Many Requests');
        expect(response.end).toHaveBeenCalledTimes(1);
        expect(headers).toEqual({
          'RateLimit-Limit': '2',
          'RateLimit-Remaining': '0',
          'RateLimit-Reset': '45',
          'Retry-After': '45',
        });
        expect(events[1].getUsage()).toEqual({
          name: 'default',
          limit: 2,
          hits: 3,
          expiresAt: NOW + 60000,
        });
        expect(events[1].getStatus()).toBe(429);
        expect(events[1].getBody()).toEqual('Too Many Requests');
        expect(events[1].getRoute()).toEqual('GET /items/:id');
        expect(events[1].getTracker()).toEqual('10.0.0.1');
        expect(log.debug).toHaveBeenCalledWith('Request throttled', {
          throttle: 'default',
          method: 'GET',
          path: '/items/42',
          status: 429,
        });

        vi.advanceTimersByTime(44500);
        response.finished = false;
        events = [];
        await handle(throttler, '/items/:id');
        expect(emitted()).toEqual(['PRE_CHECK', 'POST_CHECK']);
      });

      it('should count each client and each route apart', async () => {
        const throttler = createThrottler({ throttles: { default: { limit: 1, ttl: 60000 } } });
        await handle(throttler, '/items/:id');

        ip = '10.0.0.2';
        await handle(throttler, '/items/:id');
        ip = '10.0.0.1';
        await handle(throttler, '/login');
        await handle(throttler);
        expect(response.end).not.toHaveBeenCalled();

        await handle(throttler, '/items/:id');
        expect(response.status).toBe(429);
      });

      it('should use the limits the decorators of the action give', async () => {
        const throttler = createThrottler();
        await handle(throttler, '/login');

        expect(events[0].getLimits()).toEqual({
          default: { limit: 2, ttl: 60000 },
          login: { limit: 1, ttl: 300000 },
        });
        // The limit the client is the closest to
        expect(headers).toEqual({
          'RateLimit-Limit': '1',
          'RateLimit-Remaining': '0',
          'RateLimit-Reset': '300',
        });

        await handle(throttler, '/login');
        expect(response.status).toBe(429);
        expect(events.at(-1).getUsage().name).toEqual('login');
      });

      it('should report the limit that is exceeded for the longest, and count against all of them', async () => {
        const throttler = createThrottler({
          throttles: { short: { limit: 1, ttl: 1000 }, long: { limit: 1, ttl: 60000 } },
        });
        await handle(throttler, '/items/:id');
        await handle(throttler, '/items/:id');

        expect(events.at(-1).getUsage().name).toEqual('long');
        expect(headers['Retry-After']).toEqual('60');

        // The short one counted the refused request too: its window is still the first one
        vi.advanceTimersByTime(999);
        response.finished = false;
        await handle(throttler, '/items/:id');
        expect(events.at(-1).getUsage()).toEqual(
          expect.objectContaining({ name: 'long', hits: 3 }),
        );
      });

      it('should neither count nor add headers for an action without limits', async () => {
        await handle(createThrottler(), '/health');

        expect(emitted()).toEqual(['PRE_CHECK', 'POST_CHECK']);
        expect(events[0].getLimits()).toEqual({});
        expect(events[1].getUsages()).toEqual([]);
        expect(headers).toEqual({});
      });

      it('should count a request that matches no route against the limits of the configuration', async () => {
        const throttler = createThrottler();
        await handle(throttler);

        expect(events[0].getController()).toBeUndefined();
        expect(events[0].getHandler()).toBeUndefined();
        expect(events[0].getRoute()).toEqual(NOT_FOUND_ROUTE);
        expect(events[0].getLimits()).toEqual({ default: { limit: 2, ttl: 60000 } });

        await handle(throttler);
        await handle(throttler);
        expect(response.status).toBe(429);
      });

      it('should count a handler that is not a route of its controller as a request without a route', async () => {
        await createThrottler().handle(request, response, controller, () => {});

        expect(events[0].getRoute()).toEqual(NOT_FOUND_ROUTE);
      });

      it('should not change the configuration it was given', async () => {
        const throttles = { default: { limit: 2, ttl: 60000 } };
        await handle(createThrottler({ throttles }), '/items/:id');

        expect(Object.isFrozen(throttles)).toBe(false);
        expect(Object.isFrozen(events[0].getLimits())).toBe(true);
      });

      it('should count what a listener of PRE_CHECK set: the route, the tracker and the limits', async () => {
        const throttler = createThrottler({ storage: 'other' });
        eventManager.on(ThrottlerPreCheckEvent, (event) => {
          event
            .setRoute('*')
            .setTracker('api-key-1')
            .setLimits({ quota: { limit: 1000, ttl: 3600000 } });
        });
        await handle(throttler, '/items/:id');

        expect(otherStorage.increment).toHaveBeenCalledTimes(1);
        expect(otherStorage.increment).toHaveBeenCalledWith('["quota","*","api-key-1"]', 3600000);
        expect(events[1].getRoute()).toEqual('*');
        expect(events[1].getTracker()).toEqual('api-key-1');
        expect(events[1].getUsages()).toEqual([
          { name: 'quota', limit: 1000, hits: 1, expiresAt: NOW + 1000 },
        ]);
      });

      it('should answer with the status and the body a listener of LIMIT_EXCEEDED set', async () => {
        const throttler = createThrottler({ throttles: { default: { limit: 1, ttl: 500 } } });
        eventManager.on(ThrottlerLimitExceededEvent, (event) => {
          event.setStatus(503).setBody({ message: 'Slow down' });
        });
        await handle(throttler, '/items/:id');
        await handle(throttler, '/items/:id');

        expect(response.status).toBe(503);
        expect(response.body).toEqual({ message: 'Slow down' });
        // Never "0", which would invite the client to retry at once
        expect(headers['Retry-After']).toEqual('1');
        expect(log.debug).toHaveBeenCalledWith(
          'Request throttled',
          expect.objectContaining({ status: 503 }),
        );
      });

      it('should not add the RateLimit headers when the configuration turns them off', async () => {
        const throttler = createThrottler({
          headers: false,
          throttles: { default: { limit: 1, ttl: 60000 } },
        });
        await handle(throttler, '/items/:id');
        expect(headers).toEqual({});

        // What a 429 means for the client is still said
        await handle(throttler, '/items/:id');
        expect(headers).toEqual({ 'Retry-After': '60' });
      });

      it('should count a client whose address is unknown with the others in that case', async () => {
        ip = undefined;
        await handle(createThrottler(), '/items/:id');

        expect(events[0].getTracker()).toEqual('');
      });

      it('should do nothing for a request that is already answered', async () => {
        response.finished = true;
        await handle(createThrottler({ storage: 'other' }), '/items/:id');

        expect(emitted()).toEqual([]);
        expect(otherStorage.increment).not.toHaveBeenCalled();
      });
    });
  });
});
