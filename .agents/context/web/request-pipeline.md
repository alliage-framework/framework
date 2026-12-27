---
name: web-request-pipeline
description: 'What every HTTP request goes through in the webserver module, whatever the adapter: the steps in order, what a finished response skips, how errors reach the error middlewares, what happens to an error nobody handles, the branch and the logs of each request.'
---

# Request pipeline

`packages/webserver/src/process/pipeline.ts`. `createRequestHandlers()` turns
the controllers, the ordered middlewares and the event manager into what an
[adapter](/.agents/context/web/webserver.md#the-adapter-contract) is given:
one `handle` per route and one `fallback`. They are the only code that emits
the request events and applies the middlewares, so the behaviour below is the
same with every adapter. It is not exported: nothing outside the web process
builds a pipeline.

## The steps

Built once per route at startup; the order *is* the behaviour:

1. the `PRE_REQUEST` event;
2. the `PRE_CONTROLLER` middlewares;
3. the action. Matched route: `PRE_CONTROLLER` event → the action, called on
   its controller with the event's (writable) arguments, `request, response,
   adapterName` by default → `POST_CONTROLLER` event with the returned value.
   Fallback: status `404`, body `Not found`, `NOT_FOUND` event, then the
   response is ended;
4. the `POST_CONTROLLER` middlewares;
5. always: the response is ended (which sends the body set with `setBody`) and
   `POST_REQUEST` is emitted.

## Rules that are easy to break

- **The route is matched before step 1**, by the adapter. A `PRE_CONTROLLER`
  middleware can read the parameters, and cannot change which action runs
  (rewriting the URL or the method in a middleware does nothing).
- **A finished response skips to step 5.** It is checked before each step, so
  a `PRE_REQUEST` listener can answer by itself (CORS preflight in
  `rest-api`), and a middleware refuses a request by ending the response.
  Consequences: the fallback's `NOT_FOUND` is not emitted for a request that
  was already answered, and the `POST_CONTROLLER` middlewares do not see the
  `404` responses.
- **It is also checked inside step 3, between the `PRE_CONTROLLER` event and
  the action**: a listener that finished the response answered the request,
  so the action is not called and `POST_CONTROLLER` is not emitted. It is the
  one place that knows the route (the controller and the handler, hence its
  [metadata](/.agents/context/web/webserver.md#route-metadata)) *and* comes
  after every `PRE_CONTROLLER` middleware — where a request is refused or
  answered according to the action it targets. Before this, the only way to
  keep the action from running there was to throw, which makes an error of
  what is not one.
- **Ending the response does not stop the emission**: the listeners that come
  after the one that answered are still called, with a finished response. One
  that only makes sense before the answer checks `response.isFinished()`
  first; one that must come before another says so with a
  [priority](/.agents/context/modules/lifecycle-events.md#priorities).

## Who listens to PRE_CONTROLLER, in order

| Priority | Module | Does |
|---|---|---|
| `300` | [`throttler`](/.agents/context/web/throttler.md) | counts the request against its limits, answers a `429` |
| `200` | [`guard`](/.agents/context/web/guard.md) | asks the guards of the action, answers a refusal |
| `100` | [`response-cache`](/.agents/context/web/response-cache.md) | answers with the cached response of the action, if any |
| `0` | [`rest-api`](/.agents/context/web/rest-api.md) | validates the request, prepends the input to the arguments |

These numbers are public API. What must see every request, refused ones
included, goes above `200`; what must only see the requests that may reach the
action goes under it and above `0`, so that it also comes before validation.
- **The pipeline never uses an action's returned value.** It only passes it to
  `POST_CONTROLLER`. A plain web application writes to the `response`;
  returning a value does something only when a module such as
  [`rest-api`](/.agents/context/web/rest-api.md) listens.
- **An action that threw has no `POST_CONTROLLER` event.**
- **One request, one response.** The adapter creates the pair and calls one
  handler once; every step sees the same instances and their
  `setExtraPayload` data. Nothing is kept after the request.

## Errors

Whatever throws in steps 1 to 4 — a listener, a middleware, the action — the
pipeline goes on **with the error middlewares only**
([`handlesErrors()`](/.agents/context/web/webserver.md#middleware-order)),
each given the error, until one returns without throwing. The ordinary steps
resume from there: an error handled by a `PRE_CONTROLLER` error middleware
that does not end the response still runs the action. An error middleware
that throws passes its own error on. Without an error, error middlewares are
skipped.

An error nobody handled is **logged (`Request failed`) and never sent**:
the response gets the `status` of the error when it is a 4xx or a 5xx one
(what `http-errors`, hence `body-parser`, set), `500` otherwise, with the
standard text of that status as body. Nothing changes with the environment —
a stack trace does not belong in a response, and the logs have it. If the
headers are already sent, the error is only logged.

Step 5 has its own guard: when the body cannot be sent or a `POST_REQUEST`
listener throws, the error is logged the same way and the native response
ended, so that a client is never left waiting. That is why a handler never
rejects.

## Logs and the branch of a request

Each handler runs in a
[`fork()`](/.agents/context/modules/dependency-injection.md#branches) of its
own and binds a `requestId` (a UUID) with `LoggerFactory.bind`: **whatever any
service logs while the request is handled carries that id**, and whatever the
application binds itself (a user id, in an authentication middleware). The
web process is given the logger factory, not only a logger, for that.

- **The request is logged from the native response's `close` event**, not
  from `POST_REQUEST`: a native middleware can answer by itself and leave the
  pipeline there, and the status an action set is not always the one that was
  sent. The native response sees every end and the status that really left.
- `Request handled` (`webserver.request`): `info`, or `error` from status
  500. `Request aborted` (`warn`, no status) when the connection closed before
  the response was complete.
- **`path` is `request.getPath()`, without the query string**, where tokens
  travel. No header, no body, no address.
- The fields are passed explicitly (`requestId` included) rather than left to
  the branch: a `close` listener can be called from outside it.
- `Request failed` (`error`) carries the error nobody handled. `rest-api`
  handles every error itself and never gets there.
- A request the adapter's library refuses before calling a handler (Express
  and a URL it cannot decode) never enters the pipeline: it has no line here.

## Related

- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/express-adapter.md](/.agents/context/web/express-adapter.md)
- [web/rest-api.md](/.agents/context/web/rest-api.md)
- [web/guard.md](/.agents/context/web/guard.md)
- [web/throttler.md](/.agents/context/web/throttler.md)
- [web/response-cache.md](/.agents/context/web/response-cache.md)
