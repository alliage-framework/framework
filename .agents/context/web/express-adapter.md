---
name: web-express-adapter
description: 'How the Express adapter maps controllers, middlewares and events onto an Express app: the request pipeline in order, one Request/Response per native request, native middlewares.'
---

# Express adapter

`packages/webserver-express`: `ExpressAdapter`, registered as the
`webserver-express-adapter` service, plus `Request` / `Response`
implementations and `createNativeMiddleware`. `express` is a **peer
dependency**: the application picks the version. `config/webserver-express.yaml`
holds Express `settings` (`x-powered-by: false` by default), applied with
`app.set`.

Express's own `env` setting is set from the Alliage environment before them:
`development` in `development`, `production` otherwise. Express reads
`NODE_ENV`, which nothing sets in an Alliage application, and its default
error handler sends the stack trace to the client unless `env` is
`production`.

## The pipeline

`initialize()` builds the Express app in this order — the order *is* the
behaviour:

1. a handler emitting `PRE_REQUEST`;
2. the `PRE_CONTROLLER` middlewares;
3. one Express route per controller route. If the response is not finished:
   `PRE_CONTROLLER` event → the action, called with the event's (writable)
   arguments, `request, response, adapterName` by default → `POST_CONTROLLER`
   event with the returned value. A thrown error goes to `next(error)`;
4. a handler answering `404 Not found` and emitting `NOT_FOUND` when no route
   matched;
5. the `POST_CONTROLLER` middlewares;
6. a last handler that ends the response, emits `POST_REQUEST` and forgets the
   request.

Things that are easy to break:

- **The adapter never uses an action's returned value.** It only passes it to
  `POST_CONTROLLER`. A plain web application writes to the `response`;
  returning a value does something only when a module such as
  [`rest-api`](/.agents/context/web/rest-api.md) listens.
- **`POST_CONTROLLER` middlewares run for every request**, matched or not.
  After an error, only the error middlewares do (an `apply` with two declared
  parameters is registered as an Express error handler), until one of them
  returns without throwing. An error nobody handles ends in Express's default
  handler, and the last handler (`POST_REQUEST`) is not reached.
- **Only the first route matching a request runs its action.** The route
  handler calls `next()` to reach the `POST_CONTROLLER` middlewares, which
  would also run every other matching route (`/items/:id` then `/items/all`).
- **A finished response short-circuits**: actions and middlewares are skipped
  once `response.isFinished()`, so a `PRE_REQUEST` listener can answer by
  itself (CORS preflight in `rest-api`).
- **One `Request`/`Response` per native request.** They are kept in
  **`WeakMap`s** keyed by the native objects so that every stage sees the same
  instance and its `setExtraPayload` data. Weak on purpose: a request does not
  always reach the last handler (unhandled error, native middleware answering
  by itself, aborted connection), and a `Map` cleaned there kept those forever.
- A matched route is recorded with `request.setExtraPayload('controller_matched', true)`.

## Native Express middlewares

`createNativeMiddleware(expressMiddleware, { requestPhase, applyBefore,
applyAfter, args })` wraps an existing Express middleware (`body-parser`,
`cors`…) into an `AbstractMiddleware` **class** (register it as a service), so
that it takes part in the ordering like any other. `requestPhase` defaults to
`PRE_CONTROLLER`.

The `next` it gives to the Express middleware **rejects when called with an
error**, which is how Express middlewares refuse a request (authentication,
CSRF, body limits…): the action must not run. A middleware that answers by
itself and never calls `next` (rate limiter, CORS preflight) leaves the
pipeline there: nothing after it runs, `POST_REQUEST` included.

## Types

`getNativeRequest()` / `getReadableStream()` are annotated with Express's
`Request` type on purpose: letting TypeScript infer them names types from
packages this one does not depend on and breaks the build
([TS2742](/.agents/context/architecture/workspace.md#pnpm-is-strict)).

## Related

- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/rest-api.md](/.agents/context/web/rest-api.md)
- [sandbox/webserver-sandbox.md](/.agents/context/sandbox/webserver-sandbox.md)
