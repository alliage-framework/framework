---
sidebar_position: 14
title: The big picture
---

# The big picture

You have now met every concept of Alliage. This page puts them back together, checks that the picture holds, and gives you a glossary to come back to.

## One command, from start to finish

At the end of [your first application](../getting-started/first-application.md), a table summarized what happened when you ran one command. Here it is again in full. This time, every line should make sense.

```bash
alliage-scripts run main --env=development
```

**1. The script starts the kernel.**
`run` is one of the [three scripts](./lifecycle.md#three-scripts). It reads `alliage-modules.json` and imports the [modules](./modules.md) of the current [environment](./environments-and-build.md#the-environment), along with the ones they depend on. Those limited to another environment are left out.

**2. The kernel orders the modules.**
They are instantiated so that each one comes after its `deps`.

**3. The kernel sends `init`.**
`@alliage/di` creates the [service container](./services.md#services-and-the-container), `@alliage/lifecycle` creates the [event manager](./events.md#the-event-manager).

**4. The kernel sends `run`, and the lifecycle takes over.**
`@alliage/lifecycle` emits the [initialization events](./lifecycle.md#the-initialization-step-by-step):

- `PreInitEvent`: the modules register their services;
- `InitEvent`: `@alliage/config-loader` loads and validates [`config/*.yaml`](./configuration.md); `@alliage/service-loader` imports your files and registers your [`@Service` classes](./services.md#declaring-a-service);
- `PostInitEvent`: `@alliage/logger` applies [`config/logger.yaml`](./logging.md) and writes what was logged so far; `@alliage/events-listener-loader` subscribes your [listeners](./events.md#listening-to-an-event).

The container is frozen.

**5. The process runs.**
On `RunEvent`, `@alliage/process-manager` asks the container for all the services extending `AbstractProcess`, picks the one named `main`, and goes through [its life](./processes.md#the-life-of-a-process): `configure()`, `execute()`, `terminate()`. The container builds `MainProcess` at that moment, along with whatever its constructor needs.

**6. The command exits** with a code that reflects what `execute()` returned.

The kernel was involved in steps 1 to 4 only, and all it did was load classes and call two functions on each. Everything you would call a *feature* happened in a module.

## The map

| Concept | What it is | Where you see it | Brought by |
|---|---|---|---|
| [Kernel](./philosophy.md) | Loads the modules, sends `init` then `install`, `build` or `run` | `alliage-scripts` | `@alliage/framework` |
| [Module](./modules.md) | A unit of features, reacting to events | `alliage-modules.json` | you, or a package |
| [Lifecycle](./lifecycle.md) | The ordered events of a command | `PreInitEvent`, `RunEvent`… | `@alliage/lifecycle` |
| [Service](./services.md) | A shared object built by the container | `@Service`, `config/services.yaml` | `@alliage/di`, `@alliage/service-loader` |
| [Configuration](./configuration.md) | Validated YAML files, injected as parameters | `config/` | `@alliage/config-loader` |
| [Event](./events.md) | A named moment that anyone can react to | `AbstractEventsListener` | `@alliage/lifecycle`, `@alliage/events-listener-loader` |
| [Process](./processes.md) | An entry point of the application | `src/processes/` | `@alliage/process-manager` |
| [Environment](./environments-and-build.md) | The mode a command runs in | `--env` | `@alliage/framework` |
| [Build task](./environments-and-build.md#the-build) | A step of the build | `config/builder.yaml` | `@alliage/builder` |
| [Sandbox](./testing.md#integration-tests) | Runs the real application in a test | `integration-tests/` | `@alliage/sandbox` |
| [Controller, middleware](./web.md) | HTTP routes and filters | `src/controllers/` | `@alliage/webserver` |
| [Contract](./web.md#rest-apis-contracts) | The declaration of a REST endpoint | `src/contracts/` | `@alliage/rest-api` |
| [Guard](./guards-limits-and-caches.md#guards) | Decides whether a request may reach an action | `src/guards/`, `@Guard` | `@alliage/guard` |
| [Limit](./guards-limits-and-caches.md#limits) | How many requests a client may send | `config/throttler.yaml`, `@Throttle` | `@alliage/throttler` |
| [Cache](./guards-limits-and-caches.md#caches) | Keeps what is slow to get, values or whole responses | `config/cache.yaml`, `@CacheResponse` | `@alliage/cache`, `@alliage/response-cache` |
| [Queue, job](./queues.md) | Work sent to be done in the background | `config/queue.yaml`, `queue("name")` | `@alliage/queue` and an adapter |
| [Job processor](./queues.md#processing-a-job) | Does the jobs of a queue | `src/processors/`, `@Process` | `@alliage/queue` |
| [Logger](./logging.md) | Records what happens, under a scope | `config/logger.yaml` | `@alliage/logger` |

## Four sentences to keep

If you remember only this, you can find your way in any Alliage application:

1. **The framework loads modules and sends them events. Everything else is a module.**
2. **Your classes are services: they declare what they need, and the container provides it.**
3. **A service becomes a process, a listener or a controller by extending a base class.**
4. **To change how something behaves, listen to the event it emits.**

## Check yourself

Try to answer before opening each answer.

<details>
<summary>You created a class with <code>@Service</code> in <code>src/repositories/</code>, and the application says the service does not exist. Why?</summary>

`config/services.yaml` does not list that folder in `paths`, so `@alliage/service-loader` never imports the file. See [how the classes are found](./services.md#how-the-classes-are-found).

</details>

<details>
<summary>You want to log every command that is executed, with its duration. Where does that code go?</summary>

In an [event listener](./events.md#listening-to-an-event): a service extending `AbstractEventsListener` that handles `PreExecuteEvent` and `PostTerminateEvent`. No process has to change.

</details>

<details>
<summary>Why does <code>alliage-scripts build</code> do nothing without <code>--env=development</code>?</summary>

The default environment is `production`, and `@alliage/builder` is limited to the `development` [environment](./environments-and-build.md#development-only-modules): no module reacts to the `build` event. Production runs what was built beforehand.

</details>

<details>
<summary>The port of the web server must be different on each machine. What do you change?</summary>

Nothing in the code. In `config/webserver.yaml`, the value becomes a [placeholder](./configuration.md#values-that-depend-on-where-the-application-runs) such as `"$(PORT:number?8080)"`, and each machine sets the `PORT` environment variable.

</details>

<details>
<summary>What is the difference between <code>instanceOf(X)</code> and <code>allInstancesOf(X)</code>?</summary>

The first injects the one service that is an instance of `X`; the second injects an array of all of them. The second is how a service can be [extended without being modified](./services.md#all-the-services-of-this-kind).

</details>

<details>
<summary>Could you write a module that validates HTTP requests, like <code>@alliage/rest-api</code> does?</summary>

Yes. That module only uses public mechanisms: it listens to the writable `AdapterPreControllerEvent` and registers middlewares. See [how it is built](./web.md#how-it-is-built).

</details>

## Glossary

**Adapter** — A module that plugs a specific HTTP library into the web server defined by `@alliage/webserver`: it matches the routes, reads the requests and writes the responses. `@alliage/webserver-express` is one.

**Branch** — A part of the execution started with `fork`, in which a `BranchState` has its own value while the services stay shared.

**Build task** — A service extending `AbstractTask`, run by `alliage-scripts build` when listed in `config/builder.yaml`.

**Cache** — A service that keeps values under a key for a given time, in a store chosen in the configuration.

**Contract** — The declaration of a REST endpoint: its route, and the schemas of what it accepts and returns.

**Controller** — A service extending `AbstractController`, whose decorated methods are HTTP routes.

**Dependency** — Something a service needs, declared in `@Service` and received by its constructor: another service or a parameter.

**Environment** — The name given with `--env`, `production` by default. It selects the modules that are loaded.

**Event** — A named object emitted at a given moment, carrying data that listeners can read and, for writable events, change.

**Event listener** — A service extending `AbstractEventsListener`, which declares the events it handles.

**Event manager** — The service through which events are emitted and listened to.

**Guard** — A service extending `AbstractGuard`, which decides whether a request may reach the action it targets.

**Job** — A name and JSON data sent to a queue, to be processed in the background by a worker. Declared once with `defineJob`, which types what sends it and what processes it.

**Job processor** — A service extending `AbstractJobProcessor`, whose methods decorated with `@Process` each do the jobs of one kind.

**Kernel** — The core of `@alliage/framework`. It loads the modules and sends them `init`, then `install`, `build` or `run`.

**Lifecycle** — The sequence of events emitted for a command: the initialization events, then those of the script.

**Limit** — A number of requests a client may send to a route in a given time, counted by `@alliage/throttler`.

**Logger** — What a service writes its records with, under a scope. It is injected with `logger("scope")`.

**Manifest** — The `alliageManifest` section of a module's `package.json`: its dependencies, its environments, the files to copy at installation.

**Middleware** — A service extending `AbstractMiddleware`, applied to every HTTP request before or after the controllers.

**Module** — A class that reacts to the kernel's events, registered in `alliage-modules.json`. The unit by which features are added.

**Parameter** — A value held by the service container. Each configuration file is one, named after the file.

**Process** — A service extending `AbstractProcess`: an entry point run with `alliage-scripts run <name>`.

**Queue** — Where jobs wait to be processed, declared in `config/queue.yaml` and kept by a broker through an adapter.

**Sandbox** — A test helper that runs the real application in a temporary folder, as a separate process.

**Script** — One of the three commands of `alliage-scripts`: `install`, `build`, `run`.

**Scope** — The name a logger writes under, such as `app.orders`. The configuration sets levels and destinations by scope.

**Service** — A single, shared instance of a class, built on demand by the service container.

**Service container** — The object that knows how to build every service, and gives each one its dependencies.

**Transport** — A destination of the logs: the console, a file, or a service extending `AbstractLogTransport`.

## Where to go now

You know how Alliage works. The best way to make it stick is to build something.

| | |
|---|---|
| **[Build a CLI application](../tutorial/overview.md)** | Start here. A greeting tool that grows from one line to a tested, configurable and extensible application. It puts services, configuration, events and testing into practice. |
| **[Build a REST API](../tutorial-rest-api/overview.md)** | A meal and cocktail pairing API calling real external services, with contracts, validation and integration tests. |
| **[Create a module](../tutorial-module/overview.md)** | Package a MongoDB connection as a reusable module, with its configuration and its tests. |

For the exhaustive list of what a module offers (options, events, services), open its `README` in the [repository](https://github.com/alliage-framework/framework/tree/beta/packages).
