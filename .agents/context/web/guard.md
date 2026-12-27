---
name: web-guard
description: 'The guard module: guards as services found by class, @Guard on route metadata, the order they are asked in, what a refusal is and who answers it, why it acts on PRE_CONTROLLER with a priority, the events that replace options.'
---

# Guard

`packages/guard`. A **guard** decides whether a request may reach the action
it targets. The module asks the guards of each request and answers the ones
they refuse. Public API: `packages/guard/README.md`.

## The pieces

| | Role |
|---|---|
| `AbstractGuard` (`src/guard.ts`) | `canActivate(context)`, `isGlobal()` |
| `@Guard(...classes)` / `getGuards()` (`src/decorations.ts`) | which guards an action or a controller requires, on [route metadata](/.agents/context/web/webserver.md#route-metadata) |
| the module (`src/index.ts`) | one listener of `PRE_CONTROLLER` |

Guards are ordinary services of the application, found with
`getAllInstancesOf(AbstractGuard)`
([lookup by class](/.agents/context/modules/dependency-injection.md#how-it-behaves)).
`@Guard` takes **classes**, not names: a class is imported and checked by the
compiler, and the instance is found with `instanceof` — which holds whether
the class given is the one `@Service` wrapped or the wrapper. A required guard
that is not a service throws `UnknownGuardError` when the action is requested:
the request fails closed (the error path, a `500`), it is not let through.

No configuration file: nothing in the module is a value an application sets.

## Where it acts, and why there

A listener of the
[`PRE_CONTROLLER` event](/.agents/context/web/request-pipeline.md#the-steps)
with the [priority](/.agents/context/modules/lifecycle-events.md#priorities)
`GUARD_PRIORITY` (`200`, exported: it is public API).

- **The event, not a middleware**: a middleware does not know the route (its
  `Context` has no controller nor handler), and the event comes after every
  `PRE_CONTROLLER` middleware — authentication and CORS headers are done.
- **A priority, because the order with the other modules listening there is
  not a matter of taste** and none depends on the other: what counts requests
  must see the ones that are refused (above `200`), what answers from a cache
  must never see them (between `0` and `200`), and `rest-api` validates last
  (`0`), so that validation errors are not shown to who may not send the
  request.
- **It answers by ending the response**, which the pipeline takes as the
  answer: no action, no `POST_CONTROLLER`
  ([the rule](/.agents/context/web/request-pipeline.md#rules-that-are-easy-to-break)).
  It does not throw an error to refuse: a refusal is not an error, nothing
  below `rest-api` knows an HTTP error to throw, and the module would depend on
  the error middlewares of the application to be answered correctly.
- It does nothing on a response that is already finished (a listener of a
  higher priority answered).

## Order and results

Global guards (container order), then the controller's (base classes first),
then the action's, each **once**; all must pass; the first refusal stops the
rest.

- **Only `true` lets a request through.** `false` is a `403`, a `Denial`
  (`{ status, body? }`) is that status with the standard text of the status as
  default body, and *anything else* — `undefined` from a forgotten `return` —
  is a `403` too: a guard must fail closed.
- A guard that ended the response itself (a redirection) is left alone:
  `DENIED` is still emitted, nothing is written.
- **A guard that throws is not a refusal**: the error goes on to the pipeline
  and the error middlewares. This is how a `rest-api` application returns a
  denial in its own error format (`createHttpError`), without this module
  knowing `rest-api`.
- The guards are fetched **on the first request**, not on `PostInitEvent`
  (when only the container is kept): `getAllInstancesOf` builds them and what
  they depend on, which an `install` or a `build` has no use for.

## Events instead of options

`@guard/GUARD_EVENTS/…`: `PRE_ACTIVATE` (writable, frozen `guards`),
`POST_ACTIVATE`, `DENIED` (writable `status` and `body`). They are what
NestJS does with `APP_GUARD` providers, a `Reflector` and subclasses:

- adding or removing guards for some requests is a `PRE_ACTIVATE` listener;
- the shape of every refusal (JSON for an API) is a `DENIED` listener;
- what a guard needs to know about an action is
  [route metadata](/.agents/context/web/webserver.md#route-metadata) of the
  application, read from the `controller` and `handler` of the context.

`PRE_ACTIVATE` and `POST_ACTIVATE` are emitted for every matched request, even
without guards: a listener may add some.

## Logs

Scope `guard`: `Request denied` (`debug`: what the application chose to
answer, like the HTTP errors of `rest-api`) with `guard`, `method`, `path`
(no query string) and the `status` that was set.

## Tests

- Unit: the handler of the module with a real `EventManager` and stand-ins for
  the request and the response.
- `integration-tests/web/request-modules-scenario`: over HTTP, with an
  authentication middleware, a global guard, guards on a controller and an
  action, roles as route metadata, a `DENIED` listener; and the installation.

## Related

- [web/request-pipeline.md](/.agents/context/web/request-pipeline.md)
- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/throttler.md](/.agents/context/web/throttler.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
