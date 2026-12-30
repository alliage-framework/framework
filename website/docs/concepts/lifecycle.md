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
  ├─ PreInitEvent    modules register their services
  ├─ InitEvent       configuration files are loaded,
  │                  your services are discovered
  ├─ PostInitEvent   your listeners are subscribed
  │
  │  ─── the service container is now frozen ───
  │
  ├─ PreRunEvent
  ├─ RunEvent        your process is executed
  └─ PostRunEvent
```

`install` and `build` follow the same pattern, with `PreInstallEvent`, `InstallEvent`, `PostInstallEvent` and `PreBuildEvent`, `BuildEvent`, `PostBuildEvent` in place of the three run events. The three initialization events are identical for every script.

Each of these events is a class exported by `@alliage/lifecycle`. The class is what a module refers to when it wants to react to the event, as you will see below.

:::note[`PostRunEvent` and processes]
`@alliage/process-manager` ends the command itself as soon as the process it ran has terminated, so that the exit code reflects the result: its listener of `RunEvent` never returns. In an application that runs processes, which is every application created from a template, it is therefore the process manager that emits `PostRunEvent`, right after `PostTerminateEvent` and before it exits ([Processes](./processes.md#the-life-of-a-process)). The event is not emitted when the run did not get to its end: no process has the name that was asked for, or the termination failed.
:::

### The initialization, step by step

The three initialization events are the backbone of every Alliage application:

1. **`PreInitEvent` — declare.** Each module registers the services it provides. Nothing is built yet: a registration is only a recipe.
2. **`InitEvent` — load.** `@alliage/config-loader` reads and validates the files of `config/`. `@alliage/service-loader` imports your source files and registers the classes marked with `@Service`.
3. **`PostInitEvent` — connect.** Everything is known. `@alliage/events-listener-loader` subscribes your event listeners.

Then the service container is **frozen**: nothing can be registered any more. From this point on, the set of services and the configuration of the application are fixed, and the real work can begin on stable ground.

:::info[Why freeze?]
A container that can still change while the application runs makes behaviour depend on timing. Freezing turns a whole family of bugs into an immediate, explicit error.
:::

## Where your code fits

Your code does not appear in the diagram by itself. It is always *called by a module*, at a precise moment:

| Your code | Is called | By |
|---|---|---|
| A service's constructor | The first time something needs the service | `@alliage/di` |
| A process's `execute()` | On `RunEvent` | `@alliage/process-manager` |
| A build task's `run()` | On `BuildEvent` | `@alliage/builder` |
| An event listener's handler | Whenever the event is emitted, from `PostInitEvent` on | `@alliage/lifecycle` |

One practical consequence: an event listener of your application is subscribed on `PostInitEvent`, so it cannot listen to the initialization events themselves. Reacting to the initialization is the job of a module.

## Modules that follow the lifecycle

Now that you know the lifecycle, here is the base class that real modules extend. Instead of the four kernel events, it gives access to all of the above:

```typescript
import { AbstractLifeCycleAwareModule, PreRunEvent, on } from "@alliage/lifecycle";
import { defineService } from "@alliage/di";

export default class GreeterModule extends AbstractLifeCycleAwareModule {
  // What the module brings to the application
  provides = [defineService("greeter", Greeter)];

  // The events it reacts to
  getEventHandlers() {
    return [on(PreRunEvent, this.handlePreRun)];
  }

  handlePreRun = async (event: PreRunEvent) => {
    event.getServiceContainer().getInstanceOf(Greeter).greet();
  };
}
```

Two properties describe a module completely: **`provides`**, what it adds, and **`getEventHandlers()`**, when it acts: a list in which `on()` binds the class of an event to the method handling it ([Events](./events.md) comes back to it). Every lifecycle event carries the service container, the command-line arguments and the environment.

## What to remember

- There are **three scripts**: `install`, `build` and `run`. Each one sends `init`, then its own event.
- `@alliage/lifecycle` refines them into **`Pre…` / main / `Post…`** events on the **event manager**, each one a class (`PreRunEvent`, `RunEvent`, `PostRunEvent`).
- The **initialization** always runs first: declare (`PreInitEvent`), load (`InitEvent`), connect (`PostInitEvent`), then the container is **frozen**.
- Your code is always called by a module, at a known point of this sequence.

Next: the service container, and how your classes end up in it.
