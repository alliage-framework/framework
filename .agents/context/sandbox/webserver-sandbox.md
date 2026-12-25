---
name: sandbox-webserver-sandbox
description: 'WebserverSandbox: starts the web process of a sandboxed app on a free port, detects readiness from stdout, exposes an HTTP client; timeouts and what they mean. The adapter conformance cases: what they pin and how they are built.'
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
a free port from `get-port` unless one is given, and resolves when the child's
stdout matches

```text
Webserver started - Listening on: <port>
```

— the line written by the
[web process](/.agents/context/web/webserver.md#the-web-process). Changing
that message breaks this package and every test built on it.

If the line does not appear within `timeout` (5 s by default), `start()`
rejects with a `TimeoutExceededError` carrying the child's `stdout` and
`stderr`. A timeout almost always means the application failed to start;
**print those two fields** before looking anywhere else. The templates' tests
catch and log the error for that reason.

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
