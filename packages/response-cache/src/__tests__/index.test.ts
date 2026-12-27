/* eslint-disable max-classes-per-file */
import { Cache } from '@alliage/cache';
import { EventManager, PostInitEvent } from '@alliage/lifecycle';
import {
  AbstractController,
  AdapterPostRequestEvent,
  AdapterPreControllerEvent,
  Get,
  Post,
} from '@alliage/webserver';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { CacheResponse } from '../decorations';
import {
  ResponseCacheHitEvent,
  ResponseCachePreLookupEvent,
  ResponseCachePreStoreEvent,
} from '../events';
import ResponseCacheModule, { RESPONSE_CACHE_PRIORITY } from '..';

describe('response-cache', () => {
  describe('ResponseCacheModule', () => {
    class Controller extends AbstractController {
      @Get('/report')
      @CacheResponse({ ttl: 1000 })
      report() {}

      @Get('/greeting')
      @CacheResponse({ vary: ['Accept-Language', 'Authorization'] })
      greeting() {}

      @Get('/catalog')
      @CacheResponse({ shared: true })
      catalog() {}

      @Post('/report')
      @CacheResponse()
      create() {}

      @Get('/plain')
      plain() {}
    }

    const log = { debug: vi.fn() };
    let controller: Controller;
    let eventManager: EventManager;
    // What the cache holds, and what it was asked to keep
    let entries: Map<string, unknown>;
    let cache: { get: any; set: any };
    let serviceContainer: { getInstanceOf: any };
    let module: ResponseCacheModule;
    // The events emitted, in order
    let events: any[];

    function createExchange(
      method: string,
      url: string,
      requestHeaders: Record<string, string> = {},
    ) {
      const payload: Record<string, unknown> = {};
      // By lower-case name, as the request of an adapter finds them
      const sent = Object.fromEntries(
        Object.entries(requestHeaders).map(([name, value]) => [name.toLowerCase(), value]),
      );
      const request = {
        getMethod: () => method,
        getOriginalUrl: () => url,
        getPath: () => url.split('?')[0],
        getHeader: (name: string) => sent[name.toLowerCase()],
        getExtraPayload: (name: string) => payload[name],
        setExtraPayload: (name: string, value: unknown) => {
          payload[name] = value;
          return request;
        },
      };
      const response = {
        finished: false,
        status: 200,
        body: undefined as unknown,
        headers: {} as Record<string, string>,
        varied: [] as string[],
        isFinished: () => response.finished,
        getStatus: () => response.status,
        setStatus: vi.fn((status: number) => {
          response.status = status;
          return response;
        }),
        getBody: () => response.body,
        setBody: vi.fn((body: unknown) => {
          response.body = body;
          return response;
        }),
        getHeader: (name: string) => response.headers[name],
        setHeader: vi.fn((name: string, value: string) => {
          response.headers[name] = value;
          return response;
        }),
        append: vi.fn((_name: string, value: string) => {
          response.varied.push(value);
          return response;
        }),
        end: vi.fn(() => {
          response.finished = true;
        }),
      };
      return { request, response, payload };
    }
    type Exchange = ReturnType<typeof createExchange>;

    const preController = (exchange: Exchange, path: string, method = 'GET') =>
      module.handlePreController(
        new AdapterPreControllerEvent({
          controller,
          handler: controller
            .getRoutes()
            .find((route) => route[0] === method && route[1] === path)![2],
          request: exchange.request as any,
          response: exchange.response as any,
          arguments: [],
          adapter: 'test-adapter',
        }),
      );
    const postRequest = (exchange: Exchange) =>
      module.handlePostRequest(
        new AdapterPostRequestEvent({
          request: exchange.request as any,
          response: exchange.response as any,
          adapter: 'test-adapter',
        }),
      );
    const emitted = () => events.map((event) => event.getType().split('/').pop());

    beforeEach(() => {
      log.debug.mockClear();
      controller = new Controller();
      eventManager = new EventManager();
      events = [];
      [ResponseCachePreLookupEvent, ResponseCacheHitEvent, ResponseCachePreStoreEvent].forEach(
        (event) => eventManager.on(event, (e: unknown) => void events.push(e)),
      );
      entries = new Map();
      cache = {
        get: vi.fn(async (key: string) => entries.get(key)),
        set: vi.fn(async (key: string, value: unknown) => void entries.set(key, value)),
      };
      serviceContainer = {
        getInstanceOf: vi.fn((ctor: unknown) => {
          if (ctor === Cache) {
            return cache;
          }
          return ctor === EventManager ? eventManager : { getLogger: vi.fn(() => log) };
        }),
      };
      module = new ResponseCacheModule();
      module.handlePostInit(new PostInitEvent({ serviceContainer } as any));
    });

    describe('#getEventHandlers', () => {
      it('should listen to POST_INIT, to PRE_CONTROLLER with its priority, and to POST_REQUEST', () => {
        expect(RESPONSE_CACHE_PRIORITY).toBe(100);
        expect(module.getEventHandlers()).toEqual([
          { type: '@lifecycle/INIT_EVENTS/POST_INIT', listener: module.handlePostInit },
          {
            type: '@webserver/ADAPTER_EVENTS/PRE_CONTROLLER',
            listener: module.handlePreController,
            priority: 100,
          },
          { type: '@webserver/ADAPTER_EVENTS/POST_REQUEST', listener: module.handlePostRequest },
        ]);
      });
    });

    describe('a request that finds nothing in the cache', () => {
      it('should let the action run, then cache the response it was given', async () => {
        const exchange = createExchange('GET', '/report?page=2');

        await preController(exchange, '/report');
        expect(emitted()).toEqual(['PRE_LOOKUP']);
        expect(events[0].getKey()).toEqual('response:GET /report?page=2');
        expect(events[0].getRequest()).toBe(exchange.request);
        expect(events[0].getResponse()).toBe(exchange.response);
        expect(events[0].getController()).toBe(controller);
        expect(events[0].getHandler()).toBe(controller.getRoutes()[0][2]);
        expect(exchange.response.end).not.toHaveBeenCalled();
        expect(cache.set).not.toHaveBeenCalled();

        // What the action and the other modules did to the response
        exchange.response.status = 201;
        exchange.response.body = { total: 3 };
        exchange.response.headers = { 'Content-Type': 'application/json', 'Set-Cookie': 'a=b' };
        await postRequest(exchange);

        const entry = {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
          body: { total: 3 },
        };
        expect(emitted()).toEqual(['PRE_LOOKUP', 'PRE_STORE']);
        expect(events[1].getRequest()).toBe(exchange.request);
        expect(events[1].getResponse()).toBe(exchange.response);
        expect(events[1].getKey()).toEqual('response:GET /report?page=2');
        expect(events[1].getEntry()).toEqual(entry);
        expect(events[1].getTtl()).toBe(1000);
        expect(events[1].getCacheable()).toBe(true);
        expect(cache.set).toHaveBeenCalledWith('response:GET /report?page=2', entry, {
          ttl: 1000,
        });
        expect(log.debug).toHaveBeenCalledWith('Response cached', {
          method: 'GET',
          path: '/report',
        });
      });

      it.each([
        ['an error status', 500, 'Internal Server Error'],
        ['a redirection', 302, 'Found'],
        ['a body that was not set', 200, undefined],
      ])('should not cache a response with %s', async (_, status, body) => {
        const exchange = createExchange('GET', '/report');
        await preController(exchange, '/report');
        exchange.response.status = status;
        exchange.response.body = body;
        await postRequest(exchange);

        expect(events[1].getCacheable()).toBe(false);
        expect(cache.set).not.toHaveBeenCalled();
        expect(log.debug).not.toHaveBeenCalled();
      });

      it('should cache what a listener of PRE_STORE decided: whether, what and for how long', async () => {
        eventManager.on(ResponseCachePreStoreEvent, (event) => {
          event
            .setCacheable(true)
            .setTtl(5)
            .setEntry({ ...event.getEntry(), headers: { 'Cache-Control': 'max-age=5' } });
        });
        const exchange = createExchange('GET', '/report');
        await preController(exchange, '/report');
        exchange.response.status = 404;
        exchange.response.body = 'Not found';
        await postRequest(exchange);

        expect(cache.set).toHaveBeenCalledWith(
          'response:GET /report',
          { status: 404, headers: { 'Cache-Control': 'max-age=5' }, body: 'Not found' },
          { ttl: 5 },
        );
      });

      it('should leave the TTL to the cache when the action gives none', async () => {
        const exchange = createExchange('GET', '/greeting');
        await preController(exchange, '/greeting');
        exchange.response.body = 'Hello';
        await postRequest(exchange);

        expect(cache.set).toHaveBeenCalledWith(expect.any(String), expect.any(Object), {
          ttl: undefined,
        });
      });
    });

    describe('a request that finds a response in the cache', () => {
      const entry = {
        status: 201,
        headers: { 'Content-Type': 'text/csv' },
        body: 'a;b',
      };

      it('should answer with it and end the response, so that the action does not run', async () => {
        entries.set('response:GET /report', entry);
        const exchange = createExchange('GET', '/report');
        const order: string[] = [];
        exchange.response.setBody.mockImplementation((body: unknown) => {
          order.push('setBody');
          exchange.response.body = body;
          return exchange.response;
        });
        eventManager.on(ResponseCacheHitEvent, () => void order.push('HIT'));
        exchange.response.end.mockImplementation(() => {
          order.push('end');
          exchange.response.finished = true;
        });

        await preController(exchange, '/report');

        expect(exchange.response.status).toBe(201);
        expect(exchange.response.headers).toEqual({ 'Content-Type': 'text/csv' });
        expect(exchange.response.body).toEqual('a;b');
        // A listener of HIT can still change the response
        expect(order).toEqual(['setBody', 'HIT', 'end']);
        expect(emitted()).toEqual(['PRE_LOOKUP', 'HIT']);
        expect(events[1].getRequest()).toBe(exchange.request);
        expect(events[1].getResponse()).toBe(exchange.response);
        expect(events[1].getKey()).toEqual('response:GET /report');
        expect(events[1].getEntry()).toEqual(entry);
        expect(log.debug).toHaveBeenCalledWith('Response served from cache', {
          method: 'GET',
          path: '/report',
        });
      });

      it('should not cache it again', async () => {
        entries.set('response:GET /report', entry);
        const exchange = createExchange('GET', '/report');
        await preController(exchange, '/report');
        await postRequest(exchange);

        expect(emitted()).toEqual(['PRE_LOOKUP', 'HIT']);
        expect(cache.set).not.toHaveBeenCalled();
      });
    });

    describe('keys', () => {
      it('should look for the key a listener of PRE_LOOKUP set, and cache under it', async () => {
        eventManager.on(ResponseCachePreLookupEvent, (event) => {
          event.setKey(`${event.getKey()} user:42`);
        });
        const exchange = createExchange('GET', '/report');
        await preController(exchange, '/report');
        exchange.response.body = 'report';
        await postRequest(exchange);

        expect(cache.get).toHaveBeenCalledWith('response:GET /report user:42');
        expect(cache.set).toHaveBeenCalledWith(
          'response:GET /report user:42',
          expect.any(Object),
          expect.any(Object),
        );
      });

      it('should tell apart the requests that differ by a header the response depends on', async () => {
        const keyOf = async (requestHeaders: Record<string, string>) => {
          const exchange = createExchange('GET', '/greeting', requestHeaders);
          await preController(exchange, '/greeting');
          expect(exchange.response.varied).toEqual(['Accept-Language', 'Authorization']);
          return cache.get.mock.lastCall[0] as string;
        };

        const french = await keyOf({ 'Accept-Language': 'fr' });
        const english = await keyOf({ 'Accept-Language': 'en' });
        const authenticated = await keyOf({ 'Accept-Language': 'en', Authorization: 'secret' });

        expect(french).toMatch(/^response:GET \/greeting [0-9a-f]{64}$/);
        expect(new Set([french, english, authenticated]).size).toBe(3);
        expect(await keyOf({ 'Accept-Language': 'fr', 'X-Other': '1' })).toEqual(french);
        // The values of the headers stay out of the keys
        expect(authenticated).not.toContain('secret');
      });
    });

    describe('requests with credentials', () => {
      it.each([
        ['an Authorization header', { Authorization: 'Bearer token' }],
        ['a Cookie header', { cookie: 'session=1' }],
      ])('should neither look up nor cache the response to a request with %s', async (_, sent) => {
        entries.set('response:GET /report', { status: 200, headers: {}, body: 'cached' });
        const exchange = createExchange('GET', '/report', sent);
        await preController(exchange, '/report');
        exchange.response.body = 'for this user';
        await postRequest(exchange);

        expect(emitted()).toEqual([]);
        expect(cache.get).not.toHaveBeenCalled();
        expect(cache.set).not.toHaveBeenCalled();
        expect(exchange.response.end).not.toHaveBeenCalled();
        expect(log.debug).toHaveBeenCalledWith(
          'Response not cached for a request with credentials',
          { method: 'GET', path: '/report' },
        );
      });

      it('should cache it when the action says that its response is the same for everyone', async () => {
        const exchange = createExchange('GET', '/catalog', { Authorization: 'Bearer token' });
        await preController(exchange, '/catalog');
        exchange.response.body = 'catalog';
        await postRequest(exchange);

        // Under the same key as for a request without credentials
        expect(cache.get).toHaveBeenCalledWith('response:GET /catalog');
        expect(cache.set).toHaveBeenCalledWith(
          'response:GET /catalog',
          expect.any(Object),
          expect.any(Object),
        );
      });

      it('should cache it when the action lists the credentials among what its response depends on', async () => {
        const exchange = createExchange('GET', '/greeting', { authorization: 'Bearer token' });
        await preController(exchange, '/greeting');

        expect(emitted()).toEqual(['PRE_LOOKUP']);
      });

      it('should not cache it when the action only lists some of the credentials', async () => {
        const exchange = createExchange('GET', '/greeting', {
          Authorization: 'Bearer token',
          Cookie: 'session=1',
        });
        await preController(exchange, '/greeting');

        expect(emitted()).toEqual([]);
      });
    });

    describe('requests it leaves alone', () => {
      it.each([
        ['to an action that is not cached', 'GET', '/plain'],
        ['that are not GET requests', 'POST', '/report'],
      ])('should do nothing for the requests %s', async (_, method, path) => {
        const exchange = createExchange(method, path);
        await preController(exchange, path, method);
        exchange.response.body = 'body';
        await postRequest(exchange);

        expect(emitted()).toEqual([]);
        expect(serviceContainer.getInstanceOf).not.toHaveBeenCalled();
      });

      it('should do nothing for a request that is already answered', async () => {
        entries.set('response:GET /report', { status: 200, headers: {}, body: 'cached' });
        const exchange = createExchange('GET', '/report');
        exchange.response.finished = true;
        await preController(exchange, '/report');
        await postRequest(exchange);

        expect(emitted()).toEqual([]);
        expect(exchange.response.setBody).not.toHaveBeenCalled();
      });
    });
  });
});
