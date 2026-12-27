/* eslint-disable max-classes-per-file */
import { AbstractController, Get, RouteHandler } from '@alliage/webserver';
import { describe, it, expect } from 'vitest';

import { CacheResponse, SkipCacheResponse, getCacheOptions } from '../decorations';

describe('response-cache/decorations', () => {
  const optionsOf = (controller: AbstractController, path: string) =>
    getCacheOptions(
      controller,
      controller.getRoutes().find((route) => route[1] === path)?.[2] as RouteHandler,
    );

  describe('@CacheResponse', () => {
    it('should give its options to the action it decorates, and nothing to the others', () => {
      class Controller extends AbstractController {
        @Get('/default')
        @CacheResponse()
        default() {}

        @Get('/custom')
        @CacheResponse({ ttl: 1000, vary: ['Accept-Language'] })
        custom() {}

        @Get('/shared')
        @CacheResponse({ shared: true })
        shared() {}

        @Get('/plain')
        plain() {}
      }
      const controller = new Controller();

      expect(optionsOf(controller, '/default')).toEqual({ ttl: undefined, vary: undefined });
      expect(optionsOf(controller, '/custom')).toEqual({ ttl: 1000, vary: ['Accept-Language'] });
      expect(optionsOf(controller, '/shared')).toEqual({ shared: true });
      expect(optionsOf(controller, '/plain')).toBeUndefined();
    });

    it('should apply to every action of a controller, unless the action says otherwise', () => {
      @CacheResponse({ ttl: 1000 })
      class Controller extends AbstractController {
        @Get('/inherited')
        inherited() {}

        @Get('/custom')
        @CacheResponse({ ttl: 5 })
        custom() {}

        @Get('/skipped')
        @SkipCacheResponse()
        skipped() {}
      }
      const controller = new Controller();

      expect(optionsOf(controller, '/inherited')).toEqual({ ttl: 1000, vary: undefined });
      expect(optionsOf(controller, '/custom')).toEqual({ ttl: 5, vary: undefined });
      expect(optionsOf(controller, '/skipped')).toBeUndefined();
    });

    it.each([0, -1, NaN])('should refuse a TTL of %d when the class is defined', (ttl) => {
      expect(() => CacheResponse({ ttl })).toThrow(
        new RangeError('The TTL of a cached response must be a positive number'),
      );
    });
  });
});
