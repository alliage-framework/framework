---
name: web-express-adapter
description: 'The Express adapter: how little of Express is used (router, request, response), the settings and the env setting, what its Request and Response override and why, native Express middlewares.'
---

# Express adapter

`packages/webserver-express`: `ExpressAdapter`, registered as the
`webserver-express-adapter` service, plus `Request` / `Response`
implementations and `createNativeMiddleware`. `express` is a **peer
dependency**: the application picks the version. `config/webserver-express.yaml`
holds Express `settings` (`x-powered-by: false` by default), applied with
`app.set`.

Its name is `express`, without the version of Express
([why](/.agents/context/web/webserver.md#the-adapter-contract)).

## What Express is used for

`createRequestListener()` builds an Express app and returns it — an Express
app *is* a `node:http` request listener. It registers one Express route per
route it is given, then a last `app.use` for the fallback; each wraps the
native pair in a `Request` and a `Response` and calls the handler. That is the
whole adapter: the [pipeline](/.agents/context/web/request-pipeline.md), the
server and the errors belong to `webserver`.

- **`next` is never called**, which is what makes only the first matching
  route run (`/items/:id` registered before `/items/all` gets
  `DELETE /items/all`).
- Express's own middleware chain and error handling are therefore **not
  used**. Its default error handler is only reached by the requests Express
  refuses by itself before any route — a URL it cannot decode (`400`). That
  is what the `env` setting is still for: it is set from the Alliage
  environment (`development` in `development`, `production` otherwise) before
  the settings of the configuration, because Express reads `NODE_ENV`, which
  nothing sets in an Alliage application, and sends the stack trace unless
  `env` is `production`.
- Route paths go to Express as they are: beyond the portable `:name`
  parameters, they mean what Express 5 (path-to-regexp 8) says.

`ExpressAdapter` passes the
[conformance cases](/.agents/context/sandbox/webserver-sandbox.md#adapter-conformance-cases)
in its unit tests; what is specific to Express is tested beside them.

## Request and Response

They implement what the
[base classes](/.agents/context/web/webserver.md#request-and-response) leave
abstract by delegating to Express, which applies its settings (`trust proxy`,
`query parser`, `subdomain offset`…). Three overrides are deliberate:

- `getBody()` / `setBody()` use `req.body`, where the Express middlewares
  (`body-parser`…) put what they parsed;
- `getHeader()` uses `req.header()`, which reads `Referer` and `Referrer` as
  one header;
- `getExtraPayload()` falls back from the native request to the stored
  payload, so that what Express middlewares set on `req` (`user`,
  `session`…) is found.

The native objects are typed with `declare protected nativeRequest:
NativeRequest`: the field is the base class's, only its type is narrowed.

## Native Express middlewares

`createNativeMiddleware(expressMiddleware, { requestPhase, applyBefore,
applyAfter, args })` wraps an existing Express middleware (`body-parser`,
`cors`…) into an `AbstractMiddleware` **class** (register it as a service), so
that it takes part in the ordering like any other. `requestPhase` defaults to
`PRE_CONTROLLER`. It is given the native request and response through the
`Context`, not mounted on the Express app.

`handlesErrors()` is true for a middleware taking 4 arguments — Express's own
convention for its error middlewares, which is the one place where counting
parameters is the contract.

The `next` it gives to the Express middleware **rejects when called with an
error**, which is how Express middlewares refuse a request (authentication,
CSRF, body limits…): the action must not run. A middleware that answers by
itself and never calls `next` (rate limiter, CORS preflight) leaves the
pipeline there: nothing after it runs, `POST_REQUEST` included.

Since the route is matched before the middlewares, a native middleware that
rewrites `req.url` or `req.method` (`method-override`) does not change the
action that runs.

## Types

`getNativeRequest()` and `createRequestListener()` are annotated on purpose:
letting TypeScript infer them names types from packages this one does not
depend on and breaks the build
([TS2742](/.agents/context/architecture/workspace.md#pnpm-is-strict)).

## Related

- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/request-pipeline.md](/.agents/context/web/request-pipeline.md)
- [web/rest-api.md](/.agents/context/web/rest-api.md)
- [sandbox/webserver-sandbox.md](/.agents/context/sandbox/webserver-sandbox.md)
