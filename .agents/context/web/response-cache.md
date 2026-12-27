---
name: web-response-cache
description: 'The response-cache module: @CacheResponse on route metadata, the lookup on PRE_CONTROLLER after the guards and the store on POST_REQUEST, what is kept of a response and what is not, the key, why a request with credentials bypasses the cache unless the action says otherwise, the events.'
---

# Response cache

`packages/response-cache`. Answers the `GET` requests to a decorated action
with the response it gave before, kept in the
[cache](/.agents/context/modules/cache.md). It is a module of its own, and not
a part of `cache`, because of the
[dependency direction](/.agents/context/architecture/packages.md#dependency-direction):
it needs `webserver`, which an application that caches without a web server
must not have to install. Public API: `packages/response-cache/README.md`.

## Two listeners

| Event | Does |
|---|---|
| `PRE_CONTROLLER`, priority `RESPONSE_CACHE_PRIORITY` (`100`) | looks the response up; found, restores it and **ends the response**; not found, leaves the key and the TTL in the extra payload of the request |
| `POST_REQUEST` | for a request that carries that payload, caches the response |

- **`100`: under the guards (`200`) and the throttler (`300`), above
  `rest-api` (`0`)**
  ([the table](/.agents/context/web/request-pipeline.md#who-listens-to-pre_controller-in-order)).
  Under the guards is not negotiable: a cached response must only go to a
  request that may reach the action. Above `rest-api` only saves a
  validation.
- **A hit ends the response**, which the pipeline takes as the answer: no
  action, no `POST_CONTROLLER` event or middlewares
  ([the rule](/.agents/context/web/request-pipeline.md#rules-that-are-easy-to-break)).
  The body is given to `setBody` and sent by the adapter, like the first time.
- **The response is stored on `POST_REQUEST`**, not on `POST_CONTROLLER`: it is
  the one event that comes after everything that can still change the
  response (`rest-api` sets the body on `POST_CONTROLLER`, a middleware may
  rewrite it, an error replaces it), and its status is the final one.
- The link between the two listeners is the request's `setExtraPayload`: it
  lives exactly as long as the request, and a hit never writes it, so a hit is
  not stored again.
- The services are fetched on the first request that needs them, and only for
  a decorated `GET` route.

## What is kept

`CachedResponse`: `status`, `headers`, `body`.

- **Cacheable by default: a 2xx status and a body set with `setBody`.** A body
  sent with `send()` or streamed is not in the response object anymore;
  caching what is left would answer an empty `200` the next time.
- **Only `Content-Type` among the headers.** The others belong to one request:
  `Set-Cookie` (a cached one hands a session to everyone),
  `Access-Control-Allow-Origin`, `RateLimit-*`. The middlewares and listeners
  that set them run again on a hit, since they come before. `Content-Type` is
  kept because the adapter derives it from the body unless it was set, and a
  `text/csv` string would come back as HTML.
- **Only `GET`**: the check is in the module, not left to where the decorator
  is put — on a controller it covers `POST` actions too.

## The key

`response:<METHOD> <original URL>`, query string included; with `vary`, a
SHA-256 of the values of those request headers is appended — hashed, because a
token or a cookie has nothing to do in the keys of a store, which are listed,
logged and monitored.

**It holds nothing about the user**: a key that silently included the
`Authorization` header would cache one copy per token of what is the same for
all.

## Requests with credentials

**A request that carries an `Authorization` or a `Cookie` header bypasses the
cache** — no lookup, no `PRE_LOOKUP`, nothing stored — unless the action is
`shared: true` or its `vary` lists every such header the request has. It is
the rule of HTTP shared caches, and what makes the default safe: with a key
that holds no user, `@CacheResponse()` on `/me` would otherwise answer one
user with the account of another. A warning in a README does not protect
whoever did not read it; a cache that does nothing does.

- The cost is on purpose and visible: an application whose clients always
  send their token caches nothing until the actions say `shared`. One `debug`
  line (`Response not cached for a request with credentials`) tells why.
- `shared` is a statement about the response, checked by nobody: the module
  cannot know what an action puts in it.
- The check comes before `PRE_LOOKUP`, so a listener that completes the key
  with the user is only reached for a `shared` action. Otherwise a listener
  written for some actions would decide the safety of all the others.
- Only these two headers: they are how a browser and an API client say who
  they are. A scheme of the application's own (an `X-Api-Key`) is not known
  here, and goes in `vary`.

`vary` also appends the names to the `Vary` header of every response of the
action, hit or not: the caches between the client and the application need the
same information.

## Events and logs

`@response-cache/RESPONSE_CACHE_EVENTS/…`: `PRE_LOOKUP` (writable `key`),
`HIT` (after the response is restored and before it is ended, so that a
listener can add a header), `PRE_STORE` (writable `entry`, `ttl`,
`cacheable`). No event after the store: the cache emits its own.

Scope `response-cache`: `Response cached`, `Response served from cache` and
`Response not cached for a request with credentials` (`debug`), with the
method and the path. Never the key: it holds the query string.

An error of the cache is not caught. On the lookup it fails the request
(the error middlewares); on the store the response is already sent and the
pipeline logs it.

## Tests

- Unit: the two handlers with stand-ins for the cache, the request and the
  response.
- `integration-tests/web/request-modules-scenario`: over HTTP, a response
  served twice, the query string and `vary` in the key, requests with
  credentials left out, cached per credential and shared, a guarded and cached
  action, a `rest-api` action that is guarded and cached; and the logs of a
  denial, a store and a hit, without any error.

## Related

- [modules/cache.md](/.agents/context/modules/cache.md)
- [web/request-pipeline.md](/.agents/context/web/request-pipeline.md)
- [web/guard.md](/.agents/context/web/guard.md)
- [web/rest-api.md](/.agents/context/web/rest-api.md)
