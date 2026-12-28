# Alliage Throttler

Limits how many requests a client may send in a given time, for the whole application or action by action, and answers the ones above the limit with a `429 Too Many Requests`.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/config-loader](../config-loader)
- [@alliage/module-installer](../module-installer)
- [@alliage/logger](../logger)
- [@alliage/webserver](../webserver)

## Installation

```bash
# Using yarn
yarn add @alliage/throttler

# Using npm
npm install @alliage/throttler
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/throttler
```

Otherwise, update your `alliage-modules.json` file by adding this to the bottom, and create [`config/throttler.yaml`](#configuration):

```json
{
  // ... other modules
  "@alliage/throttler": {
    "module": "@alliage/throttler",
    "deps": [
      "@alliage/config-loader",
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/module-installer",
      "@alliage/logger",
      "@alliage/webserver"
    ],
    "envs": []
  }
}
```

Once installed, the module limits every route with the limits of its configuration: there is nothing to add to the controllers.

## Configuration

`config/throttler.yaml`:

```yaml
storage: memory
headers: true
throttles:
  default:
    limit: 100
    ttl: 60000
```

| Option | |
|---|---|
| `storage` | Name of the [storage](#storages) the requests are counted in. |
| `headers` | Whether the responses tell the client where it stands ([headers](#what-the-client-gets)). |
| `throttles` | The limits that apply to every route, by name. Each one has a `limit`, the number of requests allowed in a window, and a `ttl`, the length of a window in milliseconds. |

The default file allows a hundred requests a minute. Several limits can apply at once, each under its name, and a request must respect all of them:

```yaml
throttles:
  burst:
    limit: 10
    ttl: 1000
  default:
    limit: 1000
    ttl: 3600000
```

Every value can come from an [environment variable](../config-loader): `limit: "$(THROTTLE_LIMIT:number?100)"`.

### What is counted

- **Each client is counted apart**, by its IP address (`request.getIP()`). Behind a reverse proxy or a load balancer, every request comes from the address of the proxy unless the adapter is told to trust it: with [@alliage/webserver-express](../webserver-express), set `trust proxy` in its settings, or all your clients share one count. To count by something else — a user, an API key — see [the `PRE_CHECK` event](#counting-by-user-or-by-api-key).
- **Each route is counted apart.** A hundred requests a minute means a hundred to `GET /users` and a hundred to `POST /orders`. `GET /users/1` and `GET /users/2` are the same route, `GET /users/:id`.
- **The requests that match no route** are counted together, against the limits of the configuration: scanning for paths is limited like the rest.
- **A window starts with the first request** of a client to a route and lasts `ttl` milliseconds; the count starts again from zero with the first request after it has ended.
- **Every request is counted**, the ones that are answered with a `429` included, and the ones a [guard](../guard) refuses too: the limit is on what a client sends, not on what gets through.

## Limits for an action

`@Throttle` sets limits for an action — a method, or a property holding an action of [@alliage/rest-api](../rest-api#2-implement-it-in-a-controller) — or for every action of a controller:

```ts
import { SkipThrottle, Throttle } from '@alliage/throttler';
import { AbstractController, Get, Post } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('session_controller')
export default class SessionController extends AbstractController {
  // Five attempts a minute instead of the hundred of the configuration
  @Post('/login')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  login(request: AbstractRequest, response: AbstractResponse) {}

  // The limits of the configuration, plus one of its own
  @Post('/password-reset')
  @Throttle({ reset: { limit: 3, ttl: 3600000 } })
  resetPassword(request: AbstractRequest, response: AbstractResponse) {}

  // No limit at all
  @Get('/health')
  @SkipThrottle()
  health(request: AbstractRequest, response: AbstractResponse) {}
}
```

- `@Throttle({ name: { limit, ttl } })` **replaces** the limit of that name, or **adds** one when the configuration has none of that name.
- `@SkipThrottle()` exempts from every limit; `@SkipThrottle('burst')` from the limits of the names it is given.
- On a controller, they apply to all its actions; what decorates an action comes after, so an action can set a limit in a controller that is exempted.
- The limits are checked when the class is defined: a `limit` that is not a positive integer, or a `ttl` that is not a positive number, throws at startup.

## What the client gets

With `headers: true`, every response to a limited route carries:

| Header | |
|---|---|
| `RateLimit-Limit` | The number of requests allowed in a window. |
| `RateLimit-Remaining` | How many are left in the current one. |
| `RateLimit-Reset` | The number of seconds until the current window ends. |

When several limits apply, they describe the one the client is the closest to.

A request above a limit is answered with:

- the status `429` and the body `Too Many Requests`;
- a `Retry-After` header: the number of seconds until the limit that was exceeded lets requests through again. It is sent whatever `headers` says.

The action does not run. To change the status or the body, see [the `LIMIT_EXCEEDED` event](#throttlerlimitexceededevent).

## When the requests are counted

On the [`PRE_CONTROLLER`](../webserver#the-request-pipeline) event of the web server, with the [priority](../lifecycle#priority-of-a-listener) `THROTTLER_PRIORITY` (`300`), which the module exports:

- **after the `PRE_CONTROLLER` middlewares**: the user an authentication middleware found is there to count by, and the CORS headers are set on a `429`. It also means that a request a middleware answers by itself is not counted;
- **before the guards** of [@alliage/guard](../guard), so that the requests they refuse are counted, and before the validation of [@alliage/rest-api](../rest-api).

A request that matches no route is counted on the `NOT_FOUND` event.

## Storages

### `memory`

Counts in the memory of the process. Each instance of the application then has its own counts: with three instances behind a load balancer, a client may send up to three times the limit. It suits a single process, development and tests.

### Writing a storage

A storage is a service that extends `AbstractThrottlerStorage`. The one whose `getName()` is the `storage` of the configuration is used.

```ts
import { AbstractThrottlerStorage } from '@alliage/throttler';
import { instanceOf } from '@alliage/di';
import { Service } from '@alliage/service-loader';

@Service('redis_throttler_storage', [instanceOf(RedisClient)])
export default class RedisThrottlerStorage extends AbstractThrottlerStorage {
  constructor(private redis: RedisClient) {
    super();
  }

  getName() {
    return 'redis';
  }

  async increment(key: string, ttl: number) {
    // One script: counting and opening the window cannot be separated by another request
    const [hits, remainingTtl] = await this.redis.eval(INCREMENT_SCRIPT, {
      keys: [key],
      arguments: [String(ttl)],
    });

    return { hits, expiresAt: Date.now() + remainingTtl };
  }
}
```

`increment(key, ttl)` counts one more request under the key and returns the number of requests of the current window, this one included, and the time the window ends at (in milliseconds since the epoch). The first request of a key opens a window of `ttl` milliseconds. **It must count in one step**: reading a count and then writing it lets two requests arriving together get the same number, and a limit that leaks under load is no limit.

## Events

| Event | Name | |
|---|---|---|
| `ThrottlerPreCheckEvent` | `@throttler/THROTTLER_EVENTS/PRE_CHECK` | A request is about to be counted. |
| `ThrottlerPostCheckEvent` | `@throttler/THROTTLER_EVENTS/POST_CHECK` | The request was counted and is within its limits. |
| `ThrottlerLimitExceededEvent` | `@throttler/THROTTLER_EVENTS/LIMIT_EXCEEDED` | The request was counted and exceeds a limit. |

The three have `getRequest()`, `getResponse()`, `getRoute()` and `getTracker()`.

#### ThrottlerPreCheckEvent

- `getController(): AbstractController | undefined`, `getHandler(): RouteHandler | undefined` - The action the request is for; `undefined` when it matches no route
- `getRoute(): string` / `setRoute(route: string): this` - What is counted together: `GET /users/:id` by default, `not found` for a request that matches no route
- `getTracker(): string` / `setTracker(tracker: string): this` - Who is counted: the IP address by default
- `getLimits()` / `setLimits(limits): this` - The limits of the request, by name: those of the configuration as the decorators changed them

#### ThrottlerPostCheckEvent

- `getUsages(): readonly ThrottleUsage[]` - Where the client stands against each limit: `name`, `limit`, `hits` (the requests of the current window, this one included) and `expiresAt` (when the window ends)

#### ThrottlerLimitExceededEvent

- `getUsage(): ThrottleUsage` - The limit that was exceeded; the one that will be for the longest when there are several
- `getStatus(): number` / `setStatus(status: number): this`
- `getBody()` / `setBody(body: string | Buffer | object): this`

### Counting by user or by API key

```ts
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { ThrottlerPreCheckEvent } from '@alliage/throttler';
import { Service } from '@alliage/service-loader';

@Service('throttler_listener')
export default class ThrottlerListener extends AbstractEventsListener {
  getEventHandlers() {
    return [on(ThrottlerPreCheckEvent, this.handlePreCheck)];
  }

  handlePreCheck = (event: ThrottlerPreCheckEvent) => {
    // Set by the authentication middleware of the application
    const user = event.getRequest().getExtraPayload('user');
    if (user) {
      event.setTracker(`user:${user.id}`);
      // A wider limit for those who pay for it
      if (user.plan === 'premium') {
        event.setLimits({ default: { limit: 10000, ttl: 3600000 } });
      }
    }
  };
}
```

The same event makes a limit cover the whole application instead of each route (`event.setRoute('*')`), or exempts some requests (`event.setLimits({})`).

## Logs

Under the `throttler` scope:

| Level | Message | Fields |
|---|---|---|
| `debug` | `Throttler storage selected` | `storage` |
| `debug` | `Request throttled` | `throttle` (the name of the limit), `method`, `path`, `status` |

What a client is counted by is never logged: it is its address, or what identifies it.
