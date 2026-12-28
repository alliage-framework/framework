---
name: sandbox-webserver-sandbox
description: 'WebserverSandbox: starts the web process of a sandboxed app on a free port, knows it is ready when the port accepts connections, exposes an HTTP client and requests typed by the routes of the application; the errors of a server that does not start. The adapter conformance cases: what they pin and how they are built.'
---

# Webserver sandbox

`packages/webserver-sandbox` wraps a
[`Sandbox`](/.agents/context/sandbox/sandbox.md) to test a web application
over real HTTP. It is published for applications' own tests and used here by
`integration-tests/web`, the `rest-api` suite and the `web` and `rest`
templates.

```ts
const sandbox = new Sandbox({ scenarioPath: __dirname });
const webserver = new WebserverSandbox(sandbox);
await sandbox.init();
await webserver.start({ environment: 'development' });
const res = await webserver.getClient().get('/');
await webserver.stop();
await sandbox.clear();
```

## start()

Runs `alliage-scripts run web <port> --env=<environment>` in the sandbox, with
a free port from `get-port` unless one is given, and resolves when **a TCP
connection to `localhost:<port>` succeeds** — tried every 50 ms.

The port is probed, rather than the output read, because it is the fact a test
depends on (its first request can only succeed once the socket accepts
connections) and because it asks nothing of the application: the
[web process](/.agents/context/web/webserver.md#the-web-process) owes no
message to this package, whatever wraps it (`--use-typescript` runs the server
in a grandchild) and whether it serves HTTP or HTTPS.

It rejects, with the child's `stdout` and `stderr` on the error, in two cases:

- `ServerExitedError` as soon as the child closes before listening — a
  configuration error, a port taken in the meantime. Its `close` event is
  used, not `exit`, so that everything it wrote has been read;
- `TimeoutExceededError` after `timeout` (5 s by default) when the child is
  still running and nothing listens.

**Print those two fields** before looking anywhere else; the templates' tests
catch and log the error for that reason.

Before running anything, `start()` refuses a port that already accepts
connections (`Port <port> is already in use.`): the probe cannot tell the
application from whatever else listens there, and the test would talk to the
wrong server.

Options: `port`, `environment` (`production` by default), `isSecure` (the
client then uses `https`), `timeout`, and `commandOptions` (extra `env` for
the child).

## The client

`getClient()` is an `axios` instance whose base URL is `localhost` on the
chosen port; `getProcess()` is the child process. Both throw before `start()`
has succeeded. `stop()` kills the child and waits for it.

Two details matter in assertions:

- axios rejects on 4xx/5xx by default — catch the error or set
  `validateStatus` when testing an error response;
- the server sees the client as a loopback address whose form (`::1`,
  `127.0.0.1`, `::ffff:127.0.0.1`) depends on how the machine resolves
  `localhost`. Do not assert on one of them.

## Typed requests

`routes` holds a method for each route the sandbox was given, named after it.
The class takes the routes twice: as a type parameter, `WebserverSandbox<R>`,
and as a value, the second argument of the constructor.

```ts
type Api = {
  updateUser: {
    params: { id: number }; query: { notify?: boolean };
    body: { name: string }; response: { id: number };
  };
};
const webserver = new WebserverSandbox<Api>(sandbox, {
  updateUser: { method: 'PUT', path: '/api/users/:id' },
});
const res = await webserver.routes.updateUser({ params: { id: 42 }, body: { name: 'Jane' } });
```

- **Why both.** The type is what the compiler checks a call against; the
  value (`RouteDefinitions<R>`: a `method` and a `path` per name) is what the
  request is made from — `:name` replaced by the encoded parameter, `query`
  given to axios as `params`, `body` as `data`. A name says nothing of the
  route at runtime, so a type alone cannot do. A first version was type-only,
  with one `request('PUT /api/users/:id', …)` method keyed by method and path;
  the maintainer preferred methods named after the routes, which is also what
  made the contracts whose path the compiler does not know usable.
- **The constructor requires the definitions as soon as `R` has a route**
  (`RoutesArgument`), and `R` defaults to no route: forgetting them would
  only show as `routes.x is not a function` when the test runs.
- **The methods are built from the entries of the value**, not of the type,
  and read the method and the path when called: the value may be a module
  that exports other things than routes, which get a method nobody can call
  from TypeScript.
- **`Routes` is this package's own type** (a record of `Route`: `params`,
  `query`, `body`, `response`, all optional). The sandbox knows nothing of
  `rest-api`, which is above it; `rest-api` exports
  [`RoutesOf`](/.agents/context/web/rest-api.md#typed-tests), which produces a
  type of that shape without importing it, and its contracts are definitions
  as they are. Any other way to declare routes can do the same.
- They live under `routes`, not on the sandbox itself: a route named `start`
  or `stop` would replace a method of the class.
- A part in which nothing is required is optional, and the input itself when
  no part is required. A route **without any part takes no input**: its input
  type would be `{}`, which accepts any object, so it is `undefined` instead.
- `getClient()` stays the door for what the types refuse on purpose (an
  invalid request under test) and for the paths the methods cannot build.
- `ponytail:` only `:name` is replaced in the path. Wildcards and optional
  groups would need `compile()` of path-to-regexp, a dependency for a case no
  test here has.
- The response type is the successful one, whatever the status: with
  `validateStatus`, an error response has that type too. Typing responses by
  status would need the routes to carry their errors.
- The types are checked by the `@ts-expect-error` and `expectTypeOf` lines of
  the unit test, which only speak under
  `tsc -p packages/webserver-sandbox/tsconfig.json` (Vitest strips types), and
  for real by the `rest-api` integration scenario under
  `tsc -p packages/rest-api/tsconfig.json`.
- In the unit test, `nock.cleanAll()` runs after each test: a scope declared
  with a regular expression for the host otherwise keeps taking the requests
  of the tests that follow.

## Adapter conformance cases

`src/adapter-conformance.ts` exports `adapterConformanceCases`: the
executable form of the
[adapter contract](/.agents/context/web/webserver.md#the-adapter-contract).
Each case (`name`, `run(createAdapter)`) builds a request listener with the
adapter, serves it with a plain `http.createServer` on a free port, sends
real requests with `fetch` and rejects with an `AssertionError`. No sandbox,
no application, no test runner: `it.each(adapterConformanceCases)` is all an
adapter's test needs, and `webserver-express` runs them that way.

They live here, not in `webserver`, because this is the published test helper
of the web modules: `webserver` would ship test code in every application.

Rules when touching them:

- A case tests **the adapter alone**: its handlers are stand-ins for the
  [pipeline](/.agents/context/web/request-pipeline.md), which has its own unit
  tests in `webserver`. Events and middlewares do not belong here.
- A handler's failed assertion is collected and thrown after the exchange —
  thrown inside the handler it would be an unanswered request and a timeout.
- Only what every adapter must answer the same way is asserted. Content
  negotiation, request cookies, freshness, proxies and attachments depend on
  the library and its settings and are left out.
- The suite's own tests run it against a ~100-line adapter over bare Node.js
  (proof that the contract needs no library) and against adapters with one
  mistake each. A new case comes with the mistake it catches.

## Related

- [sandbox/sandbox.md](/.agents/context/sandbox/sandbox.md)
- [web/webserver.md](/.agents/context/web/webserver.md)
- [project/testing.md](/.agents/context/project/testing.md)
