---
name: project-testing
description: 'The three test tiers (unit, integration, templates), the rule that every change is covered end to end, what each tier needs built or on the PATH, and the traps of each.'
---

# Testing

| Tier | Command | Runs against | Needs |
|---|---|---|---|
| Unit | `pnpm test:unit` | sources of the package under test, **built `dist` of its dependencies** | dependencies built |
| Integration | `pnpm test:integration` | built packages, inside a real application | builds by itself (Nx) |
| Templates | `pnpm test:dists [name]` | packed tarballs of the built packages, installed with npm | `pnpm build` first, network |

## Every change is covered end to end

**A change is not done until a test that runs a real application would fail
without it** — an integration scenario, or the templates' tests for what
only they exercise. Directly or indirectly:

- **Directly**: a case of the suite that owns the behaviour (the table
  [below](#integration-tests)) exercises what changed — the new event through
  a listener, the option in a configuration file, the process from the
  command line, the error an application runs into.
- **Indirectly**: a scenario already goes through the changed code and
  asserts on what comes out of it. Check it rather than assume it: name the
  test and its assertion, or undo the change and see it fail.

Unit tests do not stand in for it, at any coverage: they call the handlers of
a module with a mocked container and a mocked event manager, so they say
nothing of what a real one does with them — whether the event can be
listened to, whether the service is registered before the container
freezes, whether the option survives the schema of its file and reaches the
library it is for. That is how five suites came to run only the main path of
their module while `pnpm test:unit` reported 100%: the events of `queue`
and of its adapters, all but one of those of `rest-api`, `queue:work` alone
and several options had no test an application-level mistake could have
failed.

So, for every change of behaviour:

1. find the scenario that covers it
   ([add-integration-test](/.agents/skills/add-integration-test/SKILL.md)
   says which suite);
2. if none does, add the case in the same change — to an existing scenario
   first;
3. say in the final summary which test covers the change, and whether
   directly or indirectly.

What it does not ask for:

- **What a test cannot make happen** (a connection cut by the broker) is
  listed [below](#what-they-deliberately-do-not-assert) with the reason, and
  left to the unit tests. That list is the only place where "not covered" is
  an answer.
- **A change without behaviour** has another check: `pnpm docs:check` for
  the docs, `pnpm website:build` for the website, `pnpm test:dists` for a
  template (it is their end-to-end test), `tsc` and the type tests for a
  type.
- A refactoring is covered indirectly by definition — the scenarios that
  passed before pass after — provided the code it touches has some.

## Unit tests

Vitest, one project per package (`packages/*/vitest.config.ts`), collected by
the root `vitest.config.ts`, which also holds the coverage settings. Globals
are enabled. A module is tested by calling its event handlers with a mocked
service container and event manager — no kernel is started.

- **Coverage must stay at 100%** (statements, branches, functions, lines):
  the thresholds in the root `vitest.config.ts` fail `pnpm test:unit`, and so
  the CI, below that. They are global, measured over `packages/*/src`, so
  coverage only makes sense on the whole run — `--coverage` with a single
  `--project` or file fails the thresholds by construction; the per-package
  `test:unit` scripts run without coverage for that reason. New code comes
  with its tests; a line that genuinely cannot be exercised gets a
  `/* v8 ignore … */` comment saying why, as the existing ones do.
- A package's imports of **other** packages resolve to their `dist`
  ([the stale-dist trap](/.agents/context/project/commands.md#the-stale-dist-trap)).
- `packages/webserver` aliases its own name to `src/index.ts` in its Vitest
  config, because some of its tests import `@alliage/webserver`.
- The `packages/rest-api` tests are not type-checked, but for
  `implement.test-d.ts`: the typing of its decorator is pinned there, and
  verified once more by the `rest` template
  ([rest-api](/.agents/context/web/rest-api.md#tests)).
- `packages/create-app-cli` tests create a real temporary git repository.
- **Type-level tests** are `*.test-d.ts` files in `__tests__`: Vitest only
  compiles them (`typecheck` in `packages/di/vitest.config.ts`), with
  `expectTypeOf` for what must be inferred and `// @ts-expect-error` for what
  must not compile. They have their own `tsconfig.typecheck.json` because the
  regular test files are never type-checked and do not all compile.
  `packages/di` and `packages/service-loader` have some, for the dependency
  lists and the parameter types, `packages/lifecycle` for the events and
  their listeners, `packages/queue` for the jobs declared with
  `defineJob`, and `packages/rest-api` for the actions of `implement` and
  `@Implement`; a
  package that needs them copies the two settings. **Their
  relative imports end in `.js`**, unlike those of the other test files: `tsc`
  resolves an import without its extension to `any`, the file then asserts
  nothing, and the only sign is every `@ts-expect-error` reported as unused.

## Integration tests

Nine suites, each a `test:integration` script run by Nx with `--parallel=1`:

| Suite | Covers |
|---|---|
| `integration-tests/core` | the framework and the eleven core modules, in two scenarios (below) |
| `integration-tests/web` | `webserver` + `webserver-express` over real HTTP: routes of every method, request and response, middlewares of both phases and error middlewares, the request events, the Express settings, port and host from the configuration, shutdown on a signal, HTTPS, and `WebserverSandbox` failing to start; in a second scenario, `request-modules-scenario`, what the modules acting on `PRE_CONTROLLER` do to a request, and in which order: the guards (`guard`), the limits (`throttler`), the cached responses (`response-cache`), and the three with the validation of `rest-api`, on an action that is a property of its controller (`implement`) |
| `integration-tests/rest-api` | `rest-api` in an application of its own, over real HTTP: the installation and its two default files, request and response validation with both settings of `returnErrors` and both global switches, conversion of what comes from the URL, what reaches an action (only what the contract declares, the request and the response after the input), `status`, `errors`, `validateInput` / `validateOutput`, a contract without a response, HTTP and unknown errors in both environments, the JSON parser (`maxBodySize` announced or not, a charset, another content type), CORS with and without `allowedOrigins`, routes without a contract, a contract converted from an oRPC one and called by an oRPC client made from it, requests typed by the contracts (`routesOf`), the generated OpenAPI specification (what a contract documents, the file of the configuration completing and replacing it, `schema.enable` and `schema.path`), the files of the Swagger UI and what it refuses to serve, the ten events and what a listener changes with the writable ones, the logs, and contracts the application cannot start or be documented with |
| `packages/typescript/integration-tests` | the installation (the copied `tsconfig.json`, the build task and the base path merged into the configuration of the other modules), the TypeScript build task (and a build that does not compile), a service of the application injected by its name (and under the wrong type), the configuration and the list of services compiled after it by the tasks of the builder and read by the built application, and `--use-typescript` with and without its options, and its exit code |
| `packages/queue/integration-tests` | the installation, a process that sends jobs and works on them with the memory adapter (jobs of a definition and jobs nothing describes, data refused when sent and when received, routing by job name, retries, a job that cannot be recovered, rejection, the logs of each job), an adapter of the application selected by the configuration, an undeclared queue, an unknown adapter; with a second queue left to its defaults, the seven events and what a listener changes with the writable ones (the data, the delay and the native options of a job, the concurrency of a queue, whether and when a failed job is retried), a listener that throws around a job or after its failure, a job no method takes, the jobs the memory adapter keeps as rejected, the `jobId` on what the application logs meanwhile; the `queue:work` process alone (every queue, some of them, one nothing processes, its stop on a signal); two methods for the same jobs |
| `packages/queue-bullmq/integration-tests` | **needs a Redis** (`REDIS_URL`): the adapter conformance cases against BullMQ, and a scenario with two processes — jobs that wait in Redis, processed by `queue:work`, a retry, an option and a job of BullMQ, a job in progress finished before the worker stops, the two `PRE_CREATE` events and the options of the configuration reaching the queue and the worker of BullMQ (`getWorker()`), and a rejected job kept in the failed jobs with the reason, one added with BullMQ itself and attempts of its own included |
| `packages/queue-rabbitmq/integration-tests` | **needs a RabbitMQ** (`AMQP_URL`): the same conformance cases and scenario against RabbitMQ, an option and a message of amqplib (kept through a retry), a rejected job kept in its `.failed` queue with the reason, the `PRE_ASSERT` event and a queue declared with what its listener leaves, messages published with plain AMQP (the name of a definition, no name, invalid data, a body that is not JSON and its log), and a broker that cannot be reached |
| `packages/queue-nats/integration-tests` | **needs a NATS server with JetStream** (`NATS_URL`): the same conformance cases and scenario against JetStream, a stream created on first use, an option of JetStream that makes one job of two, a rejected job kept on its `.failed` subject with the reason, the two `PRE_CREATE` events (the stream and the consumer created with what the listener leaves and `ackWait`, the stream only once), a header kept through a retry, messages published with plain NATS (by the application through `getConnection()` and `getSubject()`, the name of a definition, invalid data, a payload that is not JSON and its log), and a server that cannot be reached |
| `packages/cache/integration-tests` | the installation and its default file, a process using the cache in memory, a store of the application selected by the configuration with the default TTL, an unknown store |

The core suite has two scenarios, because they need two different
applications:

- `main-scenario` **installs** its modules with `alliage-scripts install`: the
  registration, its hash and the state of its procedures, the copied files,
  the generated `alliage-modules.d.ts`, the phases, a module and a compound
  installed from a local path, an installation procedure of the application,
  invalid manifests and dependencies; then new versions of the local module
  (a default file replaced, kept, overwritten with `--yes`), `--check`, the
  installation of the whole project, and the removal. Its tests share one
  sandbox and **depend on their order**: each starts from what the previous
  ones installed. A second sandbox of the same scenario
  (`alliage-sandbox-config.node.json`) is run **by Node.js itself**, for what
  `tsx` hides: it resolves directories and missing extensions that Node.js
  refuses. Vitest does too, which is why the unit test of the framework on a
  module registered by its directory passes with or without the resolution —
  this sandbox is the check.
- `application-scenario` starts from an application that is already set up,
  with **its own modules** registered by path: the order modules and lifecycle
  events come in for each script, environments, configuration (placeholders,
  schema defaults, every error), the five dependency kinds, branches, processes
  (arguments, exit codes, signals, a replaced process), build tasks and their
  events, the configuration and the list of services compiled by the build
  and read in production, logging (levels, scopes, transports, branches, what is kept before
  the configuration). Its modules and listeners write `[trace] …` lines when
  `APP_TRACE` is set, which is how the tests assert on an order. Its logger is
  silent unless a test sets `LOG_LEVEL`: the other tests assert on the whole
  output.

They drive a real application through
[`@alliage/sandbox`](/.agents/context/sandbox/sandbox.md). Traps:

- **The suite of a queue adapter needs its broker running**
  ([why it does not skip](/.agents/context/modules/queue-adapters.md)): a
  Redis for `queue-bullmq` (`redis-server`, or
  `docker run -p 6379:6379 redis`), a RabbitMQ for `queue-rabbitmq`
  (`rabbitmq-server`, or `docker run -p 5672:5672 rabbitmq`), a NATS server
  with JetStream for `queue-nats` (`nats-server -js`, or
  `docker run -p 4222:4222 nats -js`). CI starts them. Without one,
  `pnpm test:integration` fails on that suite with a message saying what to
  start.

- **Run them through pnpm or Nx**, never with a bare `vitest`: the scenarios
  set `"command": "tsx"`, which is found on the `PATH` only because pnpm adds
  the root `node_modules/.bin`.
- The core suite asserts on the plain text of the commands' output; Nx forces
  colors (`FORCE_COLOR`), so its Vitest config sets `FORCE_COLOR=0`. Keep that
  when adding assertions on output.
- **The logger is silent in every suite** unless a test sets `LOG_LEVEL`,
  for the same reason; a scenario must register it and have a
  `config/logger.yaml`
  ([how](/.agents/context/modules/logging.md#tests)).
- A module used by a scenario must be a `devDependency` of the suite (the
  package for the in-package suites): the sandbox links the suite's
  `node_modules`, and pnpm only puts declared dependencies there.
- **A suite lives in a package when the package is all it needs**, and in
  `integration-tests/` otherwise. The one of `rest-api` moved there, at the
  maintainer's request: its application needs a web server, an adapter and
  both sandboxes, which the module itself does not depend on — they were
  `devDependencies` of a published package for its scenario alone, and its
  `tsconfig.json` and Vitest configuration mapped the module's own name to
  its `dist` so that the scenario could import it.
- They leave nothing behind when they pass; a crash can leave
  `.alliage-sandboxes/` directories (git-ignored) that are safe to delete.
- `integration-tests/helpers.ts` is shared by every suite: `execute()`
  runs a script to its end and returns `stdout`, `stderr` and the exit code,
  `withFile()` replaces a file of the sandbox for one test, `traces()` reads
  the trace lines. It imports `@alliage/sandbox` as a type only, because it
  sits outside every package and could not resolve it at run time.
- `execute()` waits for the child's `close` event. `waitCompletion()` resolves
  on `exit`, before the streams are flushed: assert on output after it and the
  last lines can be missing.
- **A signal is sent to the pid the application writes**, not to the child
  process of the test: that one is the shell (and `tsx`) wrapping the
  application, and whether a signal reaches the application through them
  depends on the platform.
- A test that needs another configuration or a broken file rewrites it in the
  sandbox (`withFile()`), rather than adding a scenario.
- **The events of a module are asserted through a listener of the scenario**
  (`@alliage/events-listener-loader`, a `devDependency` of the suite) that
  writes a `[trace] …` line for each when `APP_TRACE` is set — a `src/trace.ts`
  of five lines in each scenario, since a scenario is copied alone — and uses
  the writable ones on **jobs or routes of its own**: what the other tests
  send must go through the listener unchanged, they assert on whole outputs.
- A line that holds what changes from a run to another (a pid, an id of a
  broker) is asserted without it, or with a pattern.

### What they deliberately do not assert

Nothing is known to be wrong today. When a scenario runs into a defect, a
test would either pin the wrong behaviour or fail: fix the code in the same
change, or list the defect here and assert around it until it is fixed. That
is how the exit code of a failing script, the exit code through
`--use-typescript`, the middleware order, the errors of native middlewares
and the export of the shell task events were found; each now has its
assertion.

`--watch` is not covered: the module blocks in `spawnSync`, so a test has no
clean way to stop the `tsx watch` it started.

Not covered for the queues either, each for want of a way to make it happen
from a test: a connection lost and opened again
([RabbitMQ](/.agents/context/modules/queue-adapters.md#rabbitmq-packagesqueue-rabbitmq)),
the `BullMQ worker error` and `NATS job request failed` records that come
with one, a Redis that cannot be reached (BullMQ waits for it instead of
failing), and `Job outcome not delivered`, which needs an adapter that fails
to answer. The unit tests of the adapters and of the worker have them.

Adding one: [add-integration-test](/.agents/skills/add-integration-test/SKILL.md).

## Template tests

`scripts/test-dists.mjs` packs every package (`pnpm pack`, so `workspace:^`
becomes a real range), copies each template plus `dists/.common` to a temporary
directory, points every `@alliage/*` dependency and an npm `overrides` entry to
the tarballs, runs `npm install`, checks in `package-lock.json` that no Alliage
package came from the registry, then runs the template's `alliage:build`,
`test:unit` and `test:integration`. It is the only check that the templates
still work with unreleased packages
([templates](/.agents/context/distribution/templates.md)).

## What to run before handing work back

`pnpm lint`, the unit tests of the packages you touched (after rebuilding what
they depend on), the integration suites that
[cover the change](#every-change-is-covered-end-to-end) — all of them,
`pnpm test:integration`, when it crosses modules —, `pnpm test:dists` when a
template or anything a template uses changed, and `pnpm docs:check`. Report
which ran, which could not, and which test covers the change.

## Related

- [project/commands.md](/.agents/context/project/commands.md)
- [sandbox/sandbox.md](/.agents/context/sandbox/sandbox.md)
- [project/ci.md](/.agents/context/project/ci.md)
