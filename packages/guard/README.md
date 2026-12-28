# Alliage Guard

Decides whether a request may reach the controller action it targets: is there a user, does it have the right role, is this resource its own. A guard is asked after the middlewares and before the action, and knows which action the request is for.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/logger](../logger)
- [@alliage/webserver](../webserver)

## Installation

```bash
# Using yarn
yarn add @alliage/guard

# Using npm
npm install @alliage/guard
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/guard
```

Otherwise, update your `alliage-modules.json` file by adding this to the bottom:

```json
{
  // ... other modules
  "@alliage/guard": {
    "module": "@alliage/guard",
    "deps": ["@alliage/di", "@alliage/lifecycle", "@alliage/logger", "@alliage/webserver"],
    "envs": []
  }
}
```

The module has no configuration file.

## Usage

### Writing a guard

A guard is a service that extends `AbstractGuard`. Its `canActivate` method receives the request and returns `true` to let it through:

```ts
import { AbstractGuard, GuardContext } from '@alliage/guard';
import { Service } from '@alliage/service-loader';

@Service('authenticated_guard')
export default class AuthenticatedGuard extends AbstractGuard {
  canActivate({ request }: GuardContext) {
    // Set by a middleware of the application, which reads the session or the token
    return request.getExtraPayload('user') !== undefined;
  }
}
```

It can be asynchronous, and has dependencies like any service: a guard that checks whether a resource belongs to the user asks for the repository it needs.

`canActivate` receives a `GuardContext`:

| Property | |
|---|---|
| `request` | The [request](../webserver#request-and-response-objects) |
| `response` | The response |
| `controller` | The controller the request is for |
| `handler` | The action of that controller |
| `adapter` | The name of the webserver adapter |

### Requiring a guard

`@Guard` requires guards for an action — a method, or a property holding an action of [@alliage/rest-api](../rest-api#2-implement-it-in-a-controller) — or for every action of a controller:

```ts
import { Guard } from '@alliage/guard';
import { AbstractController, Delete, Get } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

import AdminGuard from '../guards/admin-guard.js';
import AuthenticatedGuard from '../guards/authenticated-guard.js';

@Guard(AuthenticatedGuard)
@Service('user_controller')
export default class UserController extends AbstractController {
  @Get('/users')
  list(request: AbstractRequest, response: AbstractResponse) {
    // Needs a user
  }

  @Delete('/users/:id')
  @Guard(AdminGuard)
  delete(request: AbstractRequest, response: AbstractResponse) {
    // Needs a user, who must be an administrator
  }
}
```

- A request must pass **all** the guards. They are asked one after the other and the first one that refuses ends it there: the following ones are not asked.
- The order is: the [global guards](#global-guards), the guards of the controller (those of the classes it extends first), then those of the action; in each `@Guard`, the order they are given in. `AdminGuard` above can rely on the user `AuthenticatedGuard` checked.
- A guard is asked once per request, however many times it is required.
- `@Guard` takes the **class** of the guard, which must be registered as a service: requiring one that is not is an error when the action is requested.

### Global guards

A guard whose `isGlobal()` returns `true` applies to every action, without `@Guard`:

```ts
@Service('maintenance_guard', [parameter('parameters.maintenance')])
export default class MaintenanceGuard extends AbstractGuard {
  constructor(private maintenance: boolean) {
    super();
  }

  isGlobal = () => true;

  canActivate() {
    return this.maintenance ? { status: 503 } : true;
  }
}
```

A request that matches no route reaches no action, hence no guard: it gets the `404` of the web server.

### Refusing a request

What `canActivate` returns decides what the client gets:

| Returned | Response |
|---|---|
| `true` | None: the next guard is asked, then the action runs. |
| `false` | `403 Forbidden` |
| `{ status, body? }` | That status, with that body or, without one, the standard text of the status (`Unauthorized` for `401`). |

Anything else that is not `true` — a guard that forgot to return — refuses the request with a `403`.

The guard can prepare the response before it refuses, or answer by itself: in that case its response is left as it is.

```ts
canActivate({ request, response }: GuardContext) {
  if (request.getExtraPayload('user')) {
    return true;
  }
  response.setHeader('WWW-Authenticate', 'Bearer');
  return { status: 401 };
}
```

```ts
canActivate({ request, response }: GuardContext) {
  if (request.getExtraPayload('user')) {
    return true;
  }
  // The guard answered: nothing is added to its response
  response.redirect('/login', 302);
  return false;
}
```

A guard that **throws** does not refuse the request: the error is handled like any error of the application, by its [error middlewares](../webserver#error-middlewares). With [@alliage/rest-api](../rest-api), throwing `createHttpError(403, { message: '…' })` answers with that error, in the format of the other errors of the API.

To give every refusal the same shape, listen to the [`DENIED`](#guarddeniedevent) event instead.

### Describing an action for a guard

A guard often needs to know something about the action: the roles it is open to, the permission it takes. [`defineRouteMetadata`](../webserver#route-metadata) of `@alliage/webserver` makes the decorator that says it, and the guard reads it back from the controller and the handler it receives:

```ts
// src/roles.ts
import { defineRouteMetadata } from '@alliage/webserver';

export const roles = defineRouteMetadata<string>();
export const Role = roles.decorate;
```

```ts
@Service('role_guard')
export default class RoleGuard extends AbstractGuard {
  canActivate({ request, controller, handler }: GuardContext) {
    return roles.get(controller, handler).includes(request.getExtraPayload('user').role);
  }
}
```

```ts
@Delete('/users/:id')
@Guard(RoleGuard)
@Role('admin')
delete(request: AbstractRequest, response: AbstractResponse) {}
```

### When the guards are asked

On the [`PRE_CONTROLLER`](../webserver#the-request-pipeline) event of the web server:

- **after every `PRE_CONTROLLER` middleware**: authenticate in a middleware, which says who sent the request and refuses nothing, and decide in the guards;
- **before the other listeners of that event** that have not asked to come first, such as the validation of [@alliage/rest-api](../rest-api): a request that is refused is not validated, so its errors tell nothing to someone who may not send it;
- **before the action**, which does not run for a refused request, and neither do the `POST_CONTROLLER` event and middlewares.

The module listens with the [priority](../lifecycle#priority-of-a-listener) `GUARD_PRIORITY` (`200`), which it exports. A listener of `PRE_CONTROLLER` that must be called before the guards takes a higher one; a listener that must only see the requests the guards let through takes a lower one, or none.

## Events

| Event | Name | |
|---|---|---|
| `GuardPreActivateEvent` | `@guard/GUARD_EVENTS/PRE_ACTIVATE` | The guards of a request are about to be asked. |
| `GuardPostActivateEvent` | `@guard/GUARD_EVENTS/POST_ACTIVATE` | Every guard let the request through. |
| `GuardDeniedEvent` | `@guard/GUARD_EVENTS/DENIED` | A guard refused the request. |

`PRE_ACTIVATE` and `POST_ACTIVATE` are emitted for every request matching a route, with or without guards. The three events have these methods:

- `getRequest(): AbstractRequest`
- `getResponse(): AbstractResponse`
- `getController(): AbstractController`
- `getHandler(): RouteHandler`
- `getAdapter(): string`

#### GuardPreActivateEvent

- `getGuards(): readonly AbstractGuard[]` - The guards that will be asked, in order
- `setGuards(guards: AbstractGuard[]): this` - Replaces them: this is how a listener adds a guard to some requests, or exempts others

#### GuardPostActivateEvent

- `getGuards(): readonly AbstractGuard[]` - The guards that were asked

#### GuardDeniedEvent

- `getGuard(): AbstractGuard` - The guard that refused the request
- `getStatus(): number`
- `setStatus(status: number): this`
- `getBody(): string | Buffer | object`
- `setBody(body: string | Buffer | object): this`

For example, to answer the refusals in JSON:

```ts
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { GuardDeniedEvent } from '@alliage/guard';
import { on } from '@alliage/lifecycle';
import { Service } from '@alliage/service-loader';

@Service('denial_listener')
export default class DenialListener extends AbstractEventsListener {
  getEventHandlers() {
    return [on(GuardDeniedEvent, this.handleDenied)];
  }

  handleDenied = (event: GuardDeniedEvent) => {
    event.setBody({ message: event.getBody() });
  };
}
```

## Logs

Under the `guard` scope:

| Level | Message | Fields |
|---|---|---|
| `debug` | `Request denied` | `guard` (the name of its class), `method`, `path`, `status` |

It carries the `requestId` of the [request](../webserver#logs), like everything logged while it is handled.
