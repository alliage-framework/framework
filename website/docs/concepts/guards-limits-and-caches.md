---
sidebar_position: 11
title: Guards, limits and caches
---

# Guards, limits and caches

> **The question this page answers:** how do I decide who may call an action, how often, and how do I avoid computing the same answer twice?

A real web application needs more than routes. Some actions are only for some users, a client must not be able to send a thousand login attempts a minute, and a page that is slow to compute should not be computed for every visitor.

None of this is in the web server, and none of it is in the templates: the framework [does nothing by default](./philosophy.md). Four modules bring it, and you install the ones you need.

| Module | Answers | You write |
|---|---|---|
| `@alliage/guard` | **May** this request reach this action? | guards, and `@Guard` on the actions |
| `@alliage/throttler` | **How many** requests may a client send? | limits in `config/throttler.yaml`, `@Throttle` where they differ |
| `@alliage/cache` | Where do I **keep** what is slow to get? | calls to the `Cache` service |
| `@alliage/response-cache` | Can the last **response** of this action be sent again? | `@CacheResponse` on the actions |

```bash
yarn add @alliage/guard
yarn alliage-scripts install @alliage/guard
```

## Guards

A guard is a [service](./services.md) that extends `AbstractGuard` and answers one question about a request: may it go on?

```typescript title="src/guards/authenticated-guard.ts"
import { AbstractGuard, GuardContext } from "@alliage/guard";
import { Service } from "@alliage/service-loader";

@Service("authenticated_guard")
export default class AuthenticatedGuard extends AbstractGuard {
  canActivate({ request }: GuardContext) {
    // Set by a middleware of yours, which reads the session or the token
    return request.getExtraPayload("user") !== undefined;
  }
}
```

An action, or a whole controller, says which guards it requires:

```typescript title="src/controllers/account.ts"
@Guard(AuthenticatedGuard)
@Service("account_controller")
export default class AccountController extends AbstractController {
  @Get("/account")
  show(request: AbstractRequest, response: AbstractResponse) {
    // Only runs for a request the guard let through
  }

  @Delete("/account/:id")
  @Guard(AdminGuard)
  delete(request: AbstractRequest, response: AbstractResponse) {
    // Both guards must let the request through
  }
}
```

`true` lets the request through. `false` answers `403 Forbidden`, and the action does not run. A guard can also return the status it wants, `{ status: 401 }`.

Notice what the guard is given: the request, but also the **controller and the action** it is for. This is what a [middleware](./web.md#middlewares) does not have, and the reason guards exist: a middleware knows *who* sent the request, a guard decides whether that is enough *for this action*. Authenticate in a middleware, decide in a guard.

## Limits

Once installed, `@alliage/throttler` limits every route with what its configuration says:

```yaml title="config/throttler.yaml"
storage: memory
headers: true
throttles:
  default:
    limit: 100
    ttl: 60000
```

A hundred requests a minute, for each client and each route. Above it, the answer is `429 Too Many Requests`, with a `Retry-After` header telling when to come back. An action that needs another limit says so:

```typescript
@Post("/login")
@Throttle({ default: { limit: 5, ttl: 60000 } })
login(request: AbstractRequest, response: AbstractResponse) {}
```

## Caches

`@alliage/cache` has nothing to do with the web: it is a service that keeps values, which a command-line application uses the same way.

```typescript title="src/services/catalog.ts"
import { Cache } from "@alliage/cache";
import { instanceOf } from "@alliage/di";
import { Service } from "@alliage/service-loader";

@Service("catalog", [instanceOf(Cache), instanceOf(Database)])
export default class Catalog {
  constructor(
    private cache: Cache,
    private database: Database,
  ) {}

  findProduct(id: string) {
    // From the cache, or from the database and then cached for a minute
    return this.cache.getOrSet(`product:${id}`, () => this.database.findProduct(id), {
      ttl: 60000,
    });
  }
}
```

`@alliage/response-cache` builds on it to keep whole responses:

```typescript
@Get("/products")
@CacheResponse({ ttl: 60000 })
async list(request: AbstractRequest, response: AbstractResponse) {
  response.setBody(await this.catalog.findAll());
}
```

The first `GET /products` runs the action. For the next minute, the others get its response and the action does not run.

:::tip[With the actions of a REST API]
These decorators go the same way above an action written with `implement` of `@alliage/rest-api`, which is a property of its controller rather than a method:

```typescript
@Guard(AuthenticatedGuard)
@CacheResponse({ ttl: 60000 })
list = implement(this, listProducts, async () => this.catalog.findAll());
```
:::

:::info[Signed-in clients]
A request that carries credentials (an `Authorization` or a `Cookie` header) is left out of the cache by default: its response may be for that user only, and must not become the answer to everyone else. An action whose response is the same whoever asks says so with `@CacheResponse({ shared: true })`, and one whose response depends on the user with `@CacheResponse({ vary: ["Authorization"] })`.
:::

## One place, in one order

Guards, limits and cached responses have something in common: each must know **which action** a request is for, and each may answer **instead of** the action. So they all step in at the same place of [the path of a request](./web.md#the-path-of-a-request), the `AdapterPreControllerEvent`, as [listeners](./events.md) and nothing else:

```text
request
   │
   ├─ AdapterPreRequestEvent
   ├─ PRE_CONTROLLER middlewares     who sent it? (authentication)
   ├─ AdapterPreControllerEvent
   │     ├─ @alliage/throttler       too many requests?      → 429
   │     ├─ @alliage/guard           may it go on?           → 403
   │     ├─ @alliage/response-cache  already answered?       → the cached response
   │     └─ @alliage/rest-api        is it valid?            → 400
   ├─ the controller action
   ├─ …
```

The order is the point:

- **Limits first.** A request a guard refuses is counted too, or guessing a password would be free.
- **Guards before the cache.** A cached response only goes to a request that may reach the action.
- **Validation last.** Someone who may not send a request is not told what was wrong with it.

Four modules that know nothing of each other end up in the right order because each listener has a [priority](./events.md#the-event-manager), and the listeners of an event run from the highest to the lowest. When one of them ends the response, the web server takes it as the answer: the action does not run.

## Changing what they do

These modules have very few options, on purpose. What you would configure elsewhere is an [event](./events.md#events-that-can-be-changed) here:

| You want | Listen to |
|---|---|
| Refusals in JSON, with a message of yours | `GuardDeniedEvent` |
| A guard added to some requests, or removed | `GuardPreActivateEvent` |
| Limits by user or by API key rather than by IP address | `ThrottlerPreCheckEvent` |
| A wider limit for some clients | `ThrottlerPreCheckEvent` |
| One cached response per user | `ResponseCachePreLookupEvent` |
| A header on the responses that come from the cache | `ResponseCacheHitEvent` |

And where the cache keeps its entries, or the throttler its counts, is a service of yours: one that extends `AbstractCacheStore` or `AbstractThrottlerStorage`, named in the configuration.

## What it costs

- **The stores that come with the modules are the memory of the process.** With several instances of your application, each one has its own cache and its own counts: a client can send as many times the limit as there are instances. Fine to start with, and a store of your own (Redis, a database) when you scale out.
- **A cache trades freshness for speed.** Nothing tells the cache that the data changed: you delete the entry, or you wait for it to expire.
- **The order above is a contract.** A module of yours that listens to `AdapterPreControllerEvent` has to choose where it stands, with a priority.

## What to remember

- A **guard** decides whether a request may reach an action; `@Guard` requires it on an action or a controller.
- The **throttler** limits the requests of each client, route by route, from its configuration; `@Throttle` changes a limit for an action.
- The **cache** is a service for any application; `@CacheResponse` caches the response of an action with it.
- All of them are **listeners** of the same event, in a fixed order: limits, guards, cached responses, validation.
- Their behaviour is changed with **events**, and their storage with **services**.

**Go further:** the README of [`@alliage/guard`](https://github.com/alliage-framework/framework/tree/beta/packages/guard#readme), [`@alliage/throttler`](https://github.com/alliage-framework/framework/tree/beta/packages/throttler#readme), [`@alliage/cache`](https://github.com/alliage-framework/framework/tree/beta/packages/cache#readme) and [`@alliage/response-cache`](https://github.com/alliage-framework/framework/tree/beta/packages/response-cache#readme) lists everything each one offers.

Next: doing the work a request should not wait for.
