---
name: add-webserver-adapter
description: Add a webserver adapter for an HTTP library — the module package, the two methods of AbstractAdapter, the Request and Response subclasses, the conformance cases, tests and docs.
when-to-use:
  - Plugging another HTTP library (Fastify, Koa, a bare router…) into the webserver module
  - Changing what an existing adapter does with routes, requests or responses
when-not-to-use:
  - Changing what happens to a request (events, middlewares, errors) — that is the pipeline, in packages/webserver, for every adapter at once
  - Wrapping a middleware of the library — an adapter exposes a helper for that, it is not a new adapter
---

# Add a webserver adapter

Read first: [the adapter contract](/.agents/context/web/webserver.md#the-adapter-contract)
and [the Express adapter](/.agents/context/web/express-adapter.md), which is
the shape to copy.

## Steps

1. **Create the package** with [add-module](/.agents/skills/add-module/SKILL.md):
   `packages/webserver-<library>`, `@alliage/webserver` as a peer dependency
   and in `alliageManifest.dependencies`, the HTTP library as a **peer
   dependency** too (the application picks its version). Add the package to
   the `webserver*` [release group](/.agents/context/project/releasing.md#release-groups).
2. **Start from the check.** In the adapter's unit test:

   ```ts
   import { adapterConformanceCases } from '@alliage/webserver-sandbox';

   it.each(adapterConformanceCases)('$name', ({ run }) => run(() => new MyAdapter()));
   ```

   with `@alliage/webserver-sandbox` and `@alliage/sandbox` (its peer) in
   `devDependencies`. Every case fails; the next steps make them pass.
3. **Request and Response.** Extend `AbstractRequest` and `AbstractResponse`,
   pass the native request / response to `super()`, and implement the abstract
   methods by delegating to the library. Override a concrete method only when
   the library computes something different, and say why in a comment.
4. **The adapter.** Extend `AbstractAdapter`:
   - `getName()` returns a constant, without the version of the library;
   - `createRequestListener({ routes, fallback })` registers each route in
     order, calls `route.handle(request, response)` for the first match and
     `fallback(request, response)` otherwise, and returns the `node:http`
     listener. No event, no middleware, no `try`/`catch`, no server.
5. **Register it** in the module's `provides` with `defineService`; the web
   process finds it with `instanceOf(AbstractAdapter)`.
6. **Test what is specific** to the library beside the conformance cases
   (settings, its own error responses). Unit coverage stays at 100%.
7. **Integration.** Add a scenario with
   [add-integration-test](/.agents/skills/add-integration-test/SKILL.md) that
   runs a real application on the adapter, as `integration-tests/web` does
   for Express.
8. **Docs.** A README for the package, a line under "Available Adapters" in
   `packages/webserver/README.md`, a leaf under `.agents/context/web/`, the
   index — then [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Checks

```bash
pnpm nx build @alliage/webserver-<library>
pnpm --filter @alliage/webserver-<library> test:unit
pnpm lint
pnpm docs:check
```

The adapter needs something the contract does not give it? Change the
contract in `packages/webserver` and pin it with a new conformance case
([rules](/.agents/context/sandbox/webserver-sandbox.md#adapter-conformance-cases)),
rather than working around it in the adapter.
