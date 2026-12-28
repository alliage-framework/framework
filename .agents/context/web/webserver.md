---
name: web-webserver
description: 'The webserver module: the web process and the HTTP server it owns, controllers and route decorators, middlewares and their ordering, the adapter contract and what stays out of it, the base request and response, and what a change ripples into.'
---

# Webserver

`packages/webserver` defines what an HTTP server *is* in Alliage, owns the
server and runs every request through
[one pipeline](/.agents/context/web/request-pipeline.md). What it cannot do
is read HTTP: matching a route and wrapping the native request and response is
an **adapter**'s job; [`webserver-express`](/.agents/context/web/express-adapter.md)
is the only one. Public API: `packages/webserver/README.md`.

## The pieces

| Abstraction | Role |
|---|---|
| `AbstractController` | holds routes (`addRoute`, `getRoutes`) filled by the decorators |
| `@Get` / `@Post` / `@Put` / `@Delete` / `@Head` / `@Options` / `@Connect` / `@Trace` | method decorators registering a route on the instance |
| `defineRouteMetadata()` | what a decorator says about a route, read back from the controller and the handler |
| `AbstractMiddleware` | `getRequestPhase()` (`PRE_CONTROLLER` or `POST_CONTROLLER`), `apply(context, error?)`, `applyBefore()` / `applyAfter()`, `handlesErrors()` |
| `AbstractRequest` / `AbstractResponse` | request and response over Node's own, completed by the adapter |
| `AbstractAdapter` | `getName()`, `createRequestListener({ routes, fallback })` |
| `WebProcess` | the `web` [process](/.agents/context/modules/processes.md) |

The module itself only loads `config/webserver.yaml` (`port`, `host`,
`isSecured` + `privateKey` / `certificate`) and registers the `web-process`
service with these dependencies: the config, `instanceOf(AbstractAdapter)`,
`allInstancesOf(AbstractMiddleware)`, `allInstancesOf(AbstractController)`,
the event manager, its logger (`logger('webserver')`) and the logger factory,
which the pipeline binds each request to. Controllers and middlewares are
ordinary services of the application; being one is a matter of extending the class
([lookup by class](/.agents/context/modules/dependency-injection.md#how-it-behaves)).

`instanceOf(AbstractAdapter)` means exactly one adapter is expected.

## The web process

`alliage-scripts run web [port]` — the port argument defaults to the config.
It sorts the middlewares, builds the handlers of the
[pipeline](/.agents/context/web/request-pipeline.md), asks the adapter for a
request listener, **creates the server itself** (`http` or `https` from the
config), emits `SERVER_INITIALIZED` (the server exists, not listening yet),
listens, emits `SERVER_STARTED` and waits to be shut down; `terminate()`
closes the server and emits
`SERVER_STOPPED`.

Under the `webserver` scope it logs each route (`Route mapped`, `debug`) and
the order of the middlewares once the request listener is built, then
`Server started` (adapter, port, host, secured) and `Server stopped` at
`info`. **Never the options as a whole**: they hold the private key. A server
`error` after `listen` has nobody waiting for a promise anymore: it is logged
(`Server error`) rather than lost.

**The web process writes nothing on the standard streams by itself.** It used
to print `Webserver started - Listening on: <port>` on stdout for
[`webserver-sandbox`](/.agents/context/sandbox/webserver-sandbox.md), which
waited for it: a message had become a contract between two packages, in a
stream that is the application's (a listener printing JSON lines, a script
piping the output). The sandbox now probes the port, and `Server started` is
the log. A program that needs to know the server is up listens to
`SERVER_STARTED` or connects to the port.

The requests are logged under **`webserver.request`** by the pipeline
([how](/.agents/context/web/request-pipeline.md#logs-and-the-branch-of-a-request)),
so the lines and the scope are the same whatever the adapter: an adapter logs
nothing about a request.

The server lives here and not in the adapter because TLS, listening and
closing are the same for every HTTP library built on `node:http`: each adapter
would rewrite them, and get shutdown or a listen error slightly differently.

## The adapter contract

`src/adapter/interface.ts`. An adapter is deliberately left with nothing it
can get subtly wrong:

- `getName()` — a constant. It reaches every action (third argument), every
  `Context` and every event, so it must not carry the version of the library:
  whoever compares it would break on an upgrade.
- `createRequestListener({ routes, fallback })` — returns a `node:http`
  request listener (or a promise of one, for a library that initializes
  asynchronously). Each request must be given **exactly once** to the `handle`
  of the **first** matching route, in the order of `routes`, or to `fallback`;
  with a request and a response created for it. The handlers never reject.

What is **not** the adapter's: the events, the middlewares, the phases, the
errors, the 404, ending the response, the server. All of that used to be
spelled out in prose for adapter authors and re-implemented by each adapter;
an adapter that got one detail wrong silently broke the modules listening to
the events (`rest-api` is built entirely on them). Keep it that way: a new
need of the pipeline is met in `src/process/pipeline.ts`, not by a new duty of
the adapter.

Route paths: literal segments and `:name` parameters are the portable
grammar, decoded into `request.getParams()`. Anything else is passed as it is
and means what the adapter's library says.

The contract is `node:http` only, on purpose: `getNativeRequest()` is an
`IncomingMessage`, the server an `http.Server`. A runtime that is not built on
it (uWebSockets, a fetch-style server) is out of reach.

What an adapter must do is pinned by executable cases, not by this text: the
[conformance cases](/.agents/context/sandbox/webserver-sandbox.md#adapter-conformance-cases).

## Request and response

`src/network/`. `AbstractRequest` and `AbstractResponse` take the native
request and response and implement **what Node settles by itself** (method,
URL, path, headers, status, body, streams, extra payload). What needs a policy
or a library stays abstract: parameters, query, what depends on proxies
(protocol, host, IPs), cookies, freshness, content negotiation; and on the
response `sendBody()` (how a body is serialized and sent), `redirect()`,
cookies and attachments. Nothing here adds a dependency to do it for the
adapter.

The semantics an adapter used to define by accident are fixed in the base
classes:

- `setBody()` only keeps the body; `end()` sends it. `send()` sends at once
  and throws `BodyAlreadySetError` when a body was set. "Set" means
  `!== undefined`: `''`, `0`, `false` and `null` are bodies.
- `getStatus()` reads the native `statusCode`, so it is right whoever set it
  (a native middleware included).
- `getBody()` of a request is `undefined` until a middleware set it: parsing
  is never the adapter's job.

## Route decorators

`src/controller/decorations.ts`. They are standard (TC39) method decorators:
the route is registered in `context.addInitializer`, i.e. when the controller
is **instantiated**, on the instance. Under legacy `experimentalDecorators`
there is no `context` and they throw
([decorators](/.agents/context/project/conventions.md#decorators)).

## Route metadata

`src/controller/metadata.ts`. `defineRouteMetadata<T>()` returns a pair:
`decorate(value)`, a decorator for an action **or** a controller, and
`get(controller, handler)`, which gives the values of a route as a list — the
controller's (the classes it extends first), then the action's. It is how a
module or an application attaches something to a route (the guards it needs,
a rate limit, a role) and reads it where a request is handled: the
`PRE_CONTROLLER` / `POST_CONTROLLER` events carry both arguments.

- **It returns every value, least specific first**, and decides nothing: the
  reader takes the last one to let an action override its controller, or all
  of them to add up.
- **The values of an action are kept by instance and by handler**, written in
  an initializer like the routes: the handler is read from the instance, so it
  is the one the route was registered with even when another decorator
  replaced the method. By instance, because an initializer runs for each one
  and a key on the shared method would repeat the values.
- **The values of a controller are kept by class** and found by walking the
  prototype chain, which gives inheritance and survives a decorator that
  returns a subclass (`@Service` does), whichever side of it the decorator is
  written on.
- On one target the values are in the order the decorators are **written**
  in, though they are applied from the last to the first.
- Decorator metadata (`Symbol.metadata`) was ruled out: Node.js does not
  define the symbol, so it would need a polyfill in every application.
- `rest-api` keeps its own map for its actions (`implement`, `@Implement`):
  it holds exactly one contract per action and nothing at the class level,
  and predates this.
- **An action is a method, or a property that holds a function** — what
  `implement` of `rest-api` makes. The decorator is the same for both and
  runs the same code: the initializer of a field decorator runs once the
  property holds its value, in what `tsc` emits for ES2022 as under `tsx`
  (checked by running both; the application of the web integration suite
  runs under `tsx`), so `controller[context.name]` is the handler there too,
  and several decorators keep the order they are written in. Only the type
  of `decorate` had to accept a field; it takes one that holds a function,
  so that the compiler refuses the decorator on any other property.

## Middleware order

Within a phase, order comes from `applyBefore()` / `applyAfter()`, which return
middleware **classes**; the web process orders the list with them before
building the pipeline. It is a dependency order (each middleware after
everything that must precede it), not an `Array.prototype.sort` with a
comparator: constraints only relate some pairs, and a comparator answering
"equal" for the others ignored a constraint as soon as an unrelated middleware
sat between the two. Circular constraints are an error at startup. Middlewares
that declare nothing keep their relative order from the container, which is
not something to rely on.

A middleware is an error middleware when `handlesErrors()` returns `true`. It
is declared, not guessed from the number of parameters of `apply`: that count
changes with a default value, a rest parameter or a wrapper, and every adapter
had to sniff it.

## Adapter events

The adapter events (`src/adapter/events.ts`, one class each: `AdapterPreRequestEvent`…)
are **defined and emitted here**, by the pipeline: `PRE_REQUEST`,
`PRE_CONTROLLER`, `POST_CONTROLLER`, `NOT_FOUND`, `POST_REQUEST`; and the
three `SERVER_*` events by the web process. `PRE_CONTROLLER` is writable (the
arguments passed to the action); `POST_CONTROLLER` carries the action's
returned value. `rest-api` is built entirely on them. They keep "adapter" in
their names, which are public.

## What a change ripples into

`webserver-express` implements the adapter contract, `webserver-sandbox`
drives the process and holds the conformance cases, `rest-api` registers its
routes with `addRoute` and listens to the events, the `web` and `rest`
templates and two website tutorials use the public API. The three `webserver*`
packages are released together
([release groups](/.agents/context/project/releasing.md#release-groups)); their
cross-package tests are in `integration-tests/web`.

A change of the adapter contract is not done until a conformance case pins it.

Some unit tests import `@alliage/webserver` by name; `vitest.config.ts`
aliases it to `src/index.ts`.

## Related

- [web/request-pipeline.md](/.agents/context/web/request-pipeline.md)
- [web/express-adapter.md](/.agents/context/web/express-adapter.md)
- [web/rest-api.md](/.agents/context/web/rest-api.md)
- [sandbox/webserver-sandbox.md](/.agents/context/sandbox/webserver-sandbox.md)
