---
name: web-webserver
description: 'The webserver module: abstractions only, the web process, controllers and route decorators, middlewares and their ordering, the adapter contract and its events, and what a change ripples into.'
---

# Webserver

`packages/webserver` defines what an HTTP server *is* in Alliage and starts
none. Listening on a port is an **adapter**'s job;
[`webserver-express`](/.agents/context/web/express-adapter.md) is the only one.
Public API: `packages/webserver/README.md`.

## The pieces

| Abstraction | Role |
|---|---|
| `AbstractController` | holds routes (`addRoute`, `getRoutes`) filled by the decorators |
| `@Get` / `@Post` / `@Put` / `@Delete` / `@Head` / `@Options` / `@Connect` / `@Trace` | method decorators registering a route on the instance |
| `AbstractMiddleware` | `getRequestPhase()` (`PRE_CONTROLLER` or `POST_CONTROLLER`), `apply(context, error?)`, `applyBefore()` / `applyAfter()` |
| `AbstractRequest` / `AbstractResponse` | adapter-independent request and response |
| `AbstractAdapter` | `initialize({ controllers, middlewares, options })`, `start`, `stop`, `getNativeServer` |
| `WebProcess` | the `web` [process](/.agents/context/modules/processes.md) |

The module itself only loads `config/webserver.yaml` (`port`, `host`,
`isSecured` + `privateKey` / `certificate`) and registers the `web-process`
service with these dependencies: the config, `instanceOf(AbstractAdapter)`,
`allInstancesOf(AbstractMiddleware)`, `allInstancesOf(AbstractController)`,
the event manager and its logger (`logger('webserver')`). Controllers and middlewares are ordinary services of the
application; being one is a matter of extending the class
([lookup by class](/.agents/context/modules/dependency-injection.md#how-it-behaves)).

`instanceOf(AbstractAdapter)` means exactly one adapter is expected.

## The web process

`alliage-scripts run web [port]` — the port argument defaults to the config.
It sorts the middlewares, calls `adapter.initialize`, emits
`SERVER_INITIALIZED`, awaits `adapter.start`, emits `SERVER_STARTED`, writes

```text
Webserver started - Listening on: <port>
```

and waits to be shut down; `terminate()` stops the adapter and emits
`SERVER_STOPPED`. **That stdout line is a contract**:
[`webserver-sandbox`](/.agents/context/sandbox/webserver-sandbox.md) waits for
it to know the server is up. It is not a log, and the log that says the same
(`Server started`) does not replace it.

Under the `webserver` scope it logs each route (`Route mapped`, `debug`) and
the order of the middlewares once the adapter is initialized, then
`Server started` (adapter, port, host, secured) and `Server stopped` at
`info`. **Never the options as a whole**: they hold the private key.

The requests are logged under **`webserver.request`** by the adapter, the
only one that sees them
([how](/.agents/context/web/express-adapter.md#logs-and-the-branch-of-a-request)).
The scope belongs to this module so that it is the same whatever the adapter:
an adapter must log `Request handled` there, with `method`, `path`, `status`,
`durationMs` and `requestId`.

## Route decorators

`src/controller/decorations.ts`. They are standard (TC39) method decorators:
the route is registered in `context.addInitializer`, i.e. when the controller
is **instantiated**, on the instance. Under legacy `experimentalDecorators`
there is no `context` and they throw
([decorators](/.agents/context/project/conventions.md#decorators)).

## Middleware order

Within a phase, order comes from `applyBefore()` / `applyAfter()`, which return
middleware **classes**; the web process orders the list with them before
handing it to the adapter. It is a dependency order (each middleware after
everything that must precede it), not an `Array.prototype.sort` with a
comparator: constraints only relate some pairs, and a comparator answering
"equal" for the others ignored a constraint as soon as an unrelated middleware
sat between the two. Circular constraints are an error at startup. Middlewares
that declare nothing keep their relative order from the container, which is
not something to rely on. A middleware
whose `apply` declares the second parameter (`error`) is an error handler.

## Adapter events

The adapter events (`src/adapter/events.ts`, one class each: `AdapterPreRequestEvent`…)
are **defined here and emitted by the adapter**: `PRE_REQUEST`,
`PRE_CONTROLLER`, `POST_CONTROLLER`, `NOT_FOUND`, `POST_REQUEST`, and the
three `SERVER_*` events from the web process. `PRE_CONTROLLER` is writable (the arguments passed to the action);
`POST_CONTROLLER` carries the action's returned value. `rest-api` is built
entirely on them. An adapter that skips one silently breaks the modules
listening to it.

## What a change ripples into

`webserver-express` implements these abstractions, `webserver-sandbox` drives
the process, `rest-api` registers its routes with `addRoute` and listens to
the events, the `web` and `rest` templates and two website tutorials use the
public API. The three `webserver*` packages are released together
([release groups](/.agents/context/project/releasing.md#release-groups)); their
cross-package tests are in `integration-tests/web`.

Some unit tests import `@alliage/webserver` by name; `vitest.config.ts`
aliases it to `src/index.ts`.

## Related

- [web/express-adapter.md](/.agents/context/web/express-adapter.md)
- [web/rest-api.md](/.agents/context/web/rest-api.md)
- [modules/processes.md](/.agents/context/modules/processes.md)
- [sandbox/webserver-sandbox.md](/.agents/context/sandbox/webserver-sandbox.md)
