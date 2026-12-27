---
name: web-throttler
description: 'The throttler module: named limits from the configuration changed by decorators, what a count is keyed by, the storage contract and why it is not the cache, where it acts and why before the guards, the headers, the events that replace subclassing.'
---

# Throttler

`packages/throttler`. Counts the requests of each client against **named
limits** (`{ limit, ttl }`) and answers a `429` above one. Public API:
`packages/throttler/README.md`.

## The pieces

| | Role |
|---|---|
| `config/throttler.yaml` (`src/config.ts`) | `storage`, `headers`, `throttles`: the limits of every route, by name |
| `@Throttle` / `@SkipThrottle` / `getLimits()` (`src/decorations.ts`) | what an action or a controller changes in them |
| `Throttler` (`src/throttler.ts`, service `throttler`) | counts a request and answers it |
| `AbstractThrottlerStorage` (`src/storage/`) | `getName()`, `increment(key, ttl)` |
| the module (`src/index.ts`) | listens to `PRE_CONTROLLER` and `NOT_FOUND`, gives the request to the `Throttler` |

## Limits

The limits of a request are the ones of the configuration, **as the
decorators of its route changed them**. A decorator stores a *function* on
[route metadata](/.agents/context/web/webserver.md#route-metadata)
(`(limits) => limits`), and `getLimits()` applies them from the controller to
the action: `@Throttle` merges (same name replaces, new name adds),
`@SkipThrottle` removes some names or all. Functions rather than values
because the two decorators must compose in order — an action sets a limit in a
controller that skips them all.

`@Throttle` validates its argument with the schema of the configuration **when
the class is defined**: a limit written in the code is application input like
the one written in YAML, and a `ttl` of `NaN` would otherwise be a window that
never opens.

Installed, the module limits every route (`default`: 100 per minute in the
default file). That is deliberate: a throttler that does nothing until every
controller is decorated protects nothing.

## What a count is keyed by

`JSON.stringify([name, route, tracker])` — an array, so that no value can be
mistaken for the separator.

- **`route` is the method and the path pattern** (`GET /users/:id`), found in
  `controller.getRoutes()` from the handler. Not `request.getPath()`: every id
  would have its own count. Not the names of the class and the method: the
  name of a class depends on what decorates it
  ([logging](/.agents/context/modules/logging.md#writing-logs-in-a-module)),
  and the key must be the same in every instance sharing a storage.
- **`tracker` is `request.getIP()`**, `''` when the adapter has none. Behind a
  proxy it is the proxy's unless the adapter trusts it: the README says so,
  because the symptom is every client sharing one count.
- A request without a route is counted under `NOT_FOUND_ROUTE`, with the
  limits of the configuration only.

The three parts are writable on `PRE_CHECK`; that event is what replaces
subclassing `ThrottlerGuard` in NestJS (`getTracker`, `generateKey`,
`shouldSkip`).

## Counting

- **Fixed windows**: the first request of a key opens a window of `ttl`
  milliseconds. Simple, and one atomic operation in any storage; a client can
  send twice the limit around the edge of two windows, which a sliding window
  would prevent at the price of a storage contract few stores implement well.
- **Every limit counts every request**, exceeded or not, refused later or not:
  the limit is on what a client sends. The limit reported on a `429` is the
  exceeded one that ends last (`Retry-After` must be true for all).
- **`increment` must be atomic**: this is the whole storage contract, and why
  the storage is **not** the [cache](/.agents/context/modules/cache.md) — a
  `get` then a `set` gives two concurrent requests the same number.
- The memory storage forgets ended windows while counting, at most once a
  minute, rather than with a timer the process would have to stop. It is per
  process: N instances allow N times the limit.
- An error of the storage is not caught: it reaches the error middlewares.

## Where it acts

`PRE_CONTROLLER` with the
[priority](/.agents/context/web/request-pipeline.md#who-listens-to-pre_controller-in-order)
`THROTTLER_PRIORITY` (`300`, exported, public API), and `NOT_FOUND`.

- **Above the guards (`200`)**: a request a guard refuses must be counted, or
  guessing a credential is free. Counting first is what makes it hold
  whatever the guard does next, a guard that throws included.
- **After the middlewares**, like the guards: the tracker can be the user an
  authentication middleware found, and a `429` has the CORS headers. The cost
  is known: a body is parsed before the request is counted (bounded by the
  parser's own limit), and a request a middleware answers is never counted —
  authenticate in a middleware, refuse in a guard.
- The `Throttler` is fetched from the container at each request, so it is
  built at the first one (the storages of the application with it), not for
  the scripts that serve none.
- It answers by ending the response
  ([why](/.agents/context/web/guard.md#where-it-acts-and-why-there)); on
  `NOT_FOUND`, the pipeline's own `end()` then does nothing.

## Headers

`RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (seconds) when
`headers` is on, for the limit the client is the closest to; `Retry-After`
(seconds, never `0`) on every `429`, whatever `headers` says — it is part of
what the status means. Seconds are rounded up: a client told to wait less than
the window lasts comes back to another `429`.

## Events and logs

`@throttler/THROTTLER_EVENTS/…`: `PRE_CHECK` (writable `route`, `tracker`,
`limits`), `POST_CHECK`, `LIMIT_EXCEEDED` (writable `status`, `body`). The
limits given to `PRE_CHECK` are a copy: the event freezes them, and they may
be the configuration itself.

Scope `throttler`: `Throttler storage selected` and `Request throttled`
(`debug`). **Never the tracker**: it is an address or what identifies someone.

## Tests

- Unit: `Throttler` with the memory storage, fake timers and a real
  `EventManager`.
- `integration-tests/web/request-modules-scenario`: the installation and its
  default file, the headers, a `429` and the action that does not run, a
  tracker set by a listener, an exempted action, a guarded action whose
  refused requests are counted, a request without a route.

## Related

- [web/request-pipeline.md](/.agents/context/web/request-pipeline.md)
- [web/guard.md](/.agents/context/web/guard.md)
- [web/webserver.md](/.agents/context/web/webserver.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
