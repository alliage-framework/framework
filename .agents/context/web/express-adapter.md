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
- **`POST_CONTROLLER` middlewares run for every request**, matched or not, and
  after errors — which is how error middlewares (an `apply` with two declared
  parameters is registered as an Express error handler) see everything.
- **A finished response short-circuits**: actions and middlewares are skipped
  once `response.isFinished()`, so a `PRE_REQUEST` listener can answer by
  itself (CORS preflight in `rest-api`).
- **One `Request`/`Response` per native request.** They are kept in maps keyed
  by the native objects so that every stage sees the same instance and its
  `setExtraPayload` data, and removed in the last handler. A handler added
  after it would leak or see a fresh object.
- A matched route is recorded with `request.setExtraPayload('controller_matched', true)`.

## Native Express middlewares

`createNativeMiddleware(expressMiddleware, { requestPhase, applyBefore,
applyAfter, args })` wraps an existing Express middleware (`body-parser`,
`cors`…) into an `AbstractMiddleware` **class** (register it as a service), so
that it takes part in the ordering like any other. `requestPhase` defaults to
`PRE_CONTROLLER`.

## Types

`getNativeRequest()` / `getReadableStream()` are annotated with Express's
`Request` type on purpose: letting TypeScript infer them names types from
packages this one does not depend on and breaks the build
([TS2742](/.agents/context/architecture/workspace.md#pnpm-is-strict)).

## Related

- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/rest-api.md](/.agents/context/web/rest-api.md)
- [sandbox/webserver-sandbox.md](/.agents/context/sandbox/webserver-sandbox.md)
