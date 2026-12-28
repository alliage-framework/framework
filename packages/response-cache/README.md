# Alliage Response Cache

Answers the `GET` requests to an action with the response it gave before, kept in the [cache](../cache), instead of running the action again.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/logger](../logger)
- [@alliage/webserver](../webserver)
- [@alliage/cache](../cache)

## Installation

```bash
# Using yarn
yarn add @alliage/response-cache

# Using npm
npm install @alliage/response-cache
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/response-cache
```

Otherwise, update your `alliage-modules.json` file by adding this to the bottom:

```json
{
  // ... other modules
  "@alliage/response-cache": {
    "module": "@alliage/response-cache",
    "deps": [
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/logger",
      "@alliage/webserver",
      "@alliage/cache"
    ],
    "envs": []
  }
}
```

The module has no configuration file: where the responses are kept, and for how long by default, is the [configuration of the cache](../cache#configuration).

## Usage

`@CacheResponse` caches the responses of an action, which is a method or a property holding an action of [@alliage/rest-api](../rest-api#2-implement-it-in-a-controller):

```ts
import { instanceOf } from '@alliage/di';
import { CacheResponse } from '@alliage/response-cache';
import { AbstractController, Get } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('catalog_controller', [instanceOf(Catalog)])
export default class CatalogController extends AbstractController {
  constructor(private catalog: Catalog) {
    super();
  }

  // Computed once a minute at most, whatever the number of requests
  @Get('/products')
  @CacheResponse({ ttl: 60000 })
  async list(request: AbstractRequest, response: AbstractResponse) {
    response.setBody(await this.catalog.findAll(request.getQuery()));
  }
}
```

The first request runs the action and its response is cached; the following ones get that response, and the action does not run, until the entry expires.

| Option | |
|---|---|
| `ttl` | How long a response is kept, in milliseconds. The [`ttl` of the cache](../cache#configuration) without it. |
| `vary` | The request headers the response depends on ([below](#responses-that-depend-on-a-header)). |
| `shared` | `true` when the response is the same whoever asks: it is then cached for the requests that carry credentials too ([below](#requests-with-credentials)). |

On a controller, `@CacheResponse` applies to all its actions; an action decorated with `@CacheResponse` uses its own options, and one decorated with `@SkipCacheResponse()` is left out.

With [@alliage/rest-api](../rest-api), decorate the action that implements a contract the same way: what it returns is cached once validated.

### What is cached

- **Only `GET` requests.** The other methods change something: their actions always run.
- **Only the responses with a `2xx` status** whose body was set with `response.setBody()`, which is also what an action of a REST API does by returning a value. A body sent another way (`response.send()`, a stream) is not there to be kept, so the response is not cached.
- **The status, the body and the `Content-Type` header.** The other headers are about one request — cookies, CORS, rate limits — and are set again for each: a cached `Set-Cookie` would hand a session to everyone.
- The body must be made of what the [cache](../cache#cache) keeps: a string, or plain objects and arrays.

### What a response is cached under

By default, the method and the URL **with its query string**: `/products?page=2` and `/products?page=3` are cached apart. Nothing in the key says who sent the request: the requests of the same key get the same response.

### Requests with credentials

A request that carries an `Authorization` or a `Cookie` header comes from someone in particular, and its response may be for that person only. So, unless the action says otherwise, **such a request is left out of the cache**: it is not answered from it, and its response is not kept. The action runs, as if it was not decorated. `@CacheResponse()` on `/me` cannot hand the account of one user to the next.

An action says otherwise in one of two ways:

```ts
// The same response whoever asks: cached once, for everyone who may reach the action
@Get('/products')
@CacheResponse({ shared: true })
list(request: AbstractRequest, response: AbstractResponse) {}

// One response for each: the credentials are part of what it depends on
@Get('/me')
@CacheResponse({ vary: ['Authorization'] })
me(request: AbstractRequest, response: AbstractResponse) {}
```

- `shared: true` is what you want for a catalog that clients read while signed in. It is a statement about the response: with it, the first user's response is what the others get.
- `vary` must list every credential header the request carries (`['Authorization', 'Cookie']` for both), or the request is still left out.
- With `shared: true` and a key you complete yourself in [the `PRE_LOOKUP` event](#responsecacheprelookupevent), you decide what is shared with whom.

Who *may* reach the action is not the cache's business, and is not weakened by it: the [guards](../guard) are asked before the cache is looked up, at each request.

### Responses that depend on a header

```ts
@Get('/greeting')
@CacheResponse({ vary: ['Accept-Language'] })
greeting(request: AbstractRequest, response: AbstractResponse) {
  response.setBody(this.translator.greet(request.getHeader('Accept-Language')));
}
```

Two requests that differ by one of these headers do not share a cached response, and the response carries a `Vary` header naming them, for the caches between the client and the application. `vary: ['Authorization']` caches one response per token.

The values of the headers are not in the key itself but hashed, so that a token is never written in the keys of a store.

### When the cache is looked up

On the [`PRE_CONTROLLER`](../webserver#the-request-pipeline) event of the web server, with the [priority](../lifecycle#priority-of-a-listener) `RESPONSE_CACHE_PRIORITY` (`100`), which the module exports:

- **after the guards** of [@alliage/guard](../guard) and the limits of [@alliage/throttler](../throttler): a request that is refused never gets a cached response, and a request answered from the cache is counted;
- **before the validation** of [@alliage/rest-api](../rest-api), which a request answered from the cache does not need.

A cached response ends the request there: the action, the `POST_CONTROLLER` event and the `POST_CONTROLLER` middlewares do not run. The response of a request that found nothing is cached on the `POST_REQUEST` event, once it is complete.

### Invalidating

A cached response is an entry of the [cache](../cache), under its key. To drop one before it expires, delete it:

```ts
await this.cache.delete('response:GET /products');
```

When what must be dropped is not one known key, keep the TTL short instead: the module does not track which entries a change makes stale.

## Events

| Event | Name | |
|---|---|---|
| `ResponseCachePreLookupEvent` | `@response-cache/RESPONSE_CACHE_EVENTS/PRE_LOOKUP` | The cache is about to be looked up for a request. |
| `ResponseCacheHitEvent` | `@response-cache/RESPONSE_CACHE_EVENTS/HIT` | A cached response is about to be sent. |
| `ResponseCachePreStoreEvent` | `@response-cache/RESPONSE_CACHE_EVENTS/PRE_STORE` | The response of a request that found nothing is complete. |

The three have `getRequest()`, `getResponse()` and `getKey()`.

#### ResponseCachePreLookupEvent

- `getController(): AbstractController`, `getHandler(): RouteHandler` - The action the request is for
- `setKey(key: string): this` - Changes what the response is looked up, and then cached, under

To cache one response per user, for an action decorated with `@CacheResponse({ shared: true })` — the event is not emitted for a [request with credentials](#requests-with-credentials) otherwise:

```ts
handlePreLookup = (event: ResponseCachePreLookupEvent) => {
  const user = event.getRequest().getExtraPayload('user');
  if (user) {
    event.setKey(`${event.getKey()} user:${user.id}`);
  }
};
```

#### ResponseCacheHitEvent

- `getEntry(): Readonly<CachedResponse>` - What was cached: `status`, `headers`, `body`

It is emitted once the response holds the cached status, headers and body, and before it is sent: a listener can still add a header to it.

```ts
handleHit = (event: ResponseCacheHitEvent) => {
  event.getResponse().setHeader('X-Cache', 'HIT');
};
```

#### ResponseCachePreStoreEvent

- `getEntry(): CachedResponse` / `setEntry(entry: CachedResponse): this` - What will be cached. Add to `headers` the ones that must be sent again with the cached response
- `getTtl(): number | undefined` / `setTtl(ttl: number | undefined): this`
- `getCacheable(): boolean` / `setCacheable(cacheable: boolean): this` - Whether the response is cached: `true` by default for a `2xx` status and a body set with `setBody`

## Logs

Under the `response-cache` scope:

| Level | Message | Fields |
|---|---|---|
| `debug` | `Response cached` | `method`, `path` |
| `debug` | `Response served from cache` | `method`, `path` |
| `debug` | `Response not cached for a request with credentials` | `method`, `path` |

The `path` is without its query string, and the key is never logged.
