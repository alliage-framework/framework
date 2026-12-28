---
name: architecture-packages
description: 'What each package and top-level directory owns, the dependency direction between them, and where new code goes.'
---

# Packages and where code goes

```text
packages/
  framework/              # Kernel, AbstractModule, PrimitiveContainer, CLI helpers,
                          # and the `alliage-scripts` binary. Depends on nothing here
  di/                     # ServiceContainer + dependency declarations
  lifecycle/              # EventManager, lifecycle events, AbstractLifeCycleAwareModule
  config-loader/          # config/*.yaml → validated container parameters
  module-installer/       # `alliage-scripts install`: manifests, alliage-modules.json
  logger/                 # loggers, scopes, transports; tells what the modules it builds on do
  service-loader/         # finds @Service classes in the app and registers them
  parameters-loader/      # config/parameters.yaml → the `parameters` parameter
  process-manager/        # `alliage-scripts run <process>`, signals, shutdown
  builder/                # `alliage-scripts build`: configured build tasks
  events-listener-loader/ # services extending AbstractEventsListener → listeners
  error-handler/          # prints uncaught errors
  cache/                  # the Cache service over a store selected by name; no web dependency
  queue/                  # jobs sent to a queue and processed by workers; needs an adapter for
                          # a broker (a memory one is built in); no web dependency
  queue-bullmq/           # the BullMQ (Redis) adapter of the queue
  queue-rabbitmq/         # the RabbitMQ (AMQP) adapter of the queue
  queue-nats/             # the NATS JetStream adapter of the queue
  typescript/             # TypeScript build task, `--use-typescript`
  webserver/              # the HTTP server, the request pipeline and the `web` process; needs an adapter
  webserver-express/      # the Express adapter
  webserver-sandbox/      # test helpers: starts a web app in a sandbox; the adapter conformance cases
  rest-api/               # contracts: validation + OpenAPI for the actions implementing them
  guard/                  # guards: whether a request may reach the action it targets
  throttler/              # limits how many requests a client may send, by route
  response-cache/         # answers GET requests with the response an action gave before
  sandbox/                # test helper: runs a real app in a temporary directory
  create-app-cli/         # `create-alliage-app`: scaffolds an app from dists/
integration-tests/        # suites spanning several modules, and the one of rest-api (private packages)
dists/                    # application templates; NOT in the workspace
website/                  # Docusaurus documentation website
scripts/                  # repository tooling (check-docs, test-dists)
```

## Dependency direction

```text
framework ← di ← lifecycle ← config-loader, module-installer ← logger
                           ← service-loader, parameters-loader, builder, process-manager,
                             events-listener-loader, cache
                           ← process-manager ← queue ← queue-bullmq, queue-rabbitmq, queue-nats
                           ← webserver ← webserver-express, rest-api, guard, throttler
                  cache, webserver ← response-cache
sandbox, webserver ← webserver-sandbox (test helpers, no module code; a devDependency of the adapters)
```

Dependencies point one way. A lower package never imports a higher one — not
even for a type — because every Alliage dependency is a peer dependency the
application must install: importing `@alliage/webserver` from
`@alliage/lifecycle` would force every CLI application to install a web
server. The exact graph is `pnpm nx graph`.

`service-loader` has one **optional** dependency sideways, on `builder`, for
the build task it contributes: imported only while a build runs, never by an
application that runs
([how](/.agents/context/modules/service-loading.md#the-build-task)). The
builder does not depend on it.

`logger` sits right above what it needs for its configuration file, so that
every other module can depend on it
([which ones do](/.agents/context/modules/logging.md#where-it-sits)).

`di`, `lifecycle`, `error-handler` and `typescript` extend `AbstractModule`
directly and hook the kernel's `init` event; every other module extends
`AbstractLifeCycleAwareModule` ([module anatomy](/.agents/context/modules/module-anatomy.md)).

## Where does new code go?

- **A new capability is a new module**, not a feature of an existing one, when
  an application could want one without the other. This is the framework's
  whole point ("it does nothing by default").
- **Extending a module without changing it** is done by listening to its
  events — every module emits `PRE_`/`POST_` events around what it does
  ([events](/.agents/context/modules/lifecycle-events.md)). Reach for a new
  event before reaching for a new option.
- **Something an application's tests need** goes to `sandbox` or
  `webserver-sandbox`, which are published for that purpose.
- **Something only this repository needs** goes to `scripts/`.
- **`framework` stays minimal**: module loading, the four kernel events, the
  CLI argument helpers. It knows nothing about services or configuration.

New module: [add-module](/.agents/skills/add-module/SKILL.md).

## Related

- [architecture/workspace.md](/.agents/context/architecture/workspace.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
