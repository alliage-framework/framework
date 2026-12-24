---
sidebar_position: 3
title: Scripts and the lifecycle
---

# Scripts and the lifecycle

> **The question this page answers:** what happens, and in which order, between the moment you type a command and the moment your code runs?

## Three scripts

Everything you do with an Alliage application goes through one command, `alliage-scripts`, and one of its three scripts:

| Script | Purpose | Who does the work |
|---|---|---|
| `install` | Make the application ready to use a module | `@alliage/module-installer` |
| `build` | Produce what production will run | `@alliage/builder` |
| `run` | Execute the application | `@alliage/process-manager` |

You call them as `alliage-scripts install`, `alliage-scripts build` and `alliage-scripts run`.

The scripts of your `package.json` (`alliage:run:dev`, `alliage:build`…) are shortcuts for these, with a few options added.

Notice the last column. The `run` script itself does not know how to run anything: it tells the modules that it is time to run, and one of them takes care of it. The same goes for `install` and `build`.

## Two events per script

Each script makes the kernel send exactly two events to the modules:

```text
alliage-scripts install   →   init, then install
alliage-scripts build     →   init, then build
alliage-scripts run       →   init, then run
```

`init` is where modules set up what the others will need: this is when `@alliage/di` creates the service container, and `@alliage/lifecycle` the event manager. The second event is where the actual work happens.

## From four events to a lifecycle

Four events are not enough for modules to coordinate. "Load the configuration" must happen before "create the services that read it", which must happen before "run the process".

The `@alliage/lifecycle` module solves this. It listens to the kernel's events and breaks each one down into finer events, sent through the **event manager**: an object that any part of the application can use to emit events and to listen to them.

Here is everything that happens for `alliage-scripts run`:

```text
kernel: init
  └─ each module prepares itself (the service container
     and the event manager are created)

kernel: run
  │
  ├─ INIT_EVENTS.PRE_INIT    modules register their services
  ├─ INIT_EVENTS.INIT        configuration files are loaded,
  │                          your services are discovered
  ├─ INIT_EVENTS.POST_INIT   your listeners are subscribed
  │
  │  ─── the service container is now frozen ───
  │
  ├─ RUN_EVENTS.PRE_RUN
  ├─ RUN_EVENTS.RUN          your process is executed
  └─ RUN_EVENTS.POST_RUN
```

`install` and `build` follow the same pattern, with `INSTALL_EVENTS` and `BUILD_EVENTS` in place of `RUN_EVENTS`. The three initialization events are identical for every script.

:::caution[`POST_RUN` and processes]
`@alliage/process-manager` ends the command as soon as the process it ran has terminated, so that the exit code reflects the result. In an application that runs processes, which is every application created from a template, `RUN_EVENTS.POST_RUN` is therefore never reached. To act when the application stops, listen to `PROCESS_EVENTS.POST_TERMINATE` ([Processes](./processes.md#the-life-of-a-process)).
:::

### The initialization, step by step

The three `INIT_EVENTS` are the backbone of every Alliage application:

1. **`PRE_INIT` — declare.** Each module registers the services it provides. Nothing is built yet: a registration is only a recipe.
2. **`INIT` — load.** `@alliage/config-loader` reads and validates the files of `config/`. `@alliage/service-loader` imports your source files and registers the classes marked with `@Service`.
3. **`POST_INIT` — connect.** Everything is known. `@alliage/events-listener-loader` subscribes your event listeners.

Then the service container is **frozen**: nothing can be registered any more. From this point on, the set of services and the configuration of the application are fixed, and the real work can begin on stable ground.

:::info[Why freeze?]
A container that can still change while the application runs makes behaviour depend on timing. Freezing turns a whole family of bugs into an immediate, explicit error.
:::

## Where your code fits

Your code does not appear in the diagram by itself. It is always *called by a module*, at a precise moment:

| Your code | Is called | By |
|---|---|---|
| A service's constructor | The first time something needs the service | `@alliage/di` |
| A process's `execute()` | On `RUN_EVENTS.RUN` | `@alliage/process-manager` |
| A build task's `run()` | On `BUILD_EVENTS.BUILD` | `@alliage/builder` |
| An event listener's handler | Whenever the event is emitted, from `POST_INIT` on | `@alliage/lifecycle` |

One practical consequence: an event listener of your application is subscribed on `POST_INIT`, so it cannot listen to the initialization events themselves. Reacting to the initialization is the job of a module.

## Modules that follow the lifecycle

Now that you know the lifecycle, here is the base class that real modules extend. Instead of the four kernel events, it gives access to all of the above:

```typescript
import { AbstractLifeCycleAwareModule, RUN_EVENTS, LifeCycleRunEvent } from "@alliage/lifecycle";
import { defineService } from "@alliage/di";

export default class GreeterModule extends AbstractLifeCycleAwareModule {
  // What the module brings to the application
  provides = [defineService("greeter", Greeter)];

  // The events it reacts to
  getEventHandlers() {
    return {
      [RUN_EVENTS.PRE_RUN]: this.handlePreRun,
    };
  }

  handlePreRun = async (event: LifeCycleRunEvent) => {
    event.getServiceContainer().getInstanceOf(Greeter).greet();
  };
}
```

Two properties describe a module completely: **`provides`**, what it adds, and **`getEventHandlers()`**, when it acts. Every lifecycle event carries the service container, the command-line arguments and the environment.

## What to remember

- There are **three scripts**: `install`, `build` and `run`. Each one sends `init`, then its own event.
- `@alliage/lifecycle` refines them into **`PRE_` / main / `POST_`** events on the **event manager**.
- The **initialization** always runs first: declare (`PRE_INIT`), load (`INIT`), connect (`POST_INIT`), then the container is **frozen**.
- Your code is always called by a module, at a known point of this sequence.

Next: the service container, and how your classes end up in it.
