---
name: modules-lifecycle-events
description: 'The event manager, the lifecycle events emitted around each kernel event and their order, when the service container freezes, and how a module defines its own events.'
---

# Lifecycle and events

`packages/lifecycle`. It turns the four kernel events into an event bus, and
that bus is how modules talk to each other.

## The event manager

`EventManager` (`src/event-manager.ts`), registered as the `event_manager`
service: `on(type, listener)` returns an unsubscribe function; `emit(type,
...args)` calls the listeners **one after the other, awaiting each**, in
registration order. Since modules are loaded in dependency order, a module's
listeners run after those of the modules it depends on. A listener that throws
stops the emission.

## Order of events

For a script (`install`, `build` or `run`):

```text
kernel init      → every module's onInit; di creates the container, lifecycle the event manager
kernel <script>  → lifecycle emits:
    INIT_EVENTS.PRE_INIT      registerServices() of every lifecycle-aware module
    INIT_EVENTS.INIT          config-loader loads the configs; service-loader loads the app's services
    INIT_EVENTS.POST_INIT     events-listener-loader subscribes the app's listeners
    ── service container frozen ──
    <X>_EVENTS.PRE_<X>
    <X>_EVENTS.<X>            module-installer / builder / process-manager do their work
    <X>_EVENTS.POST_<X>
```

`INIT_EVENTS` are emitted inside the script's kernel event, not during the
kernel's `init` — which is why they know the `INITIALIZATION_CONTEXT`.

Consequences:

- **Register services in `registerServices()`**, or at the latest on `INIT`.
  After `POST_INIT` the container is frozen and `registerService` throws.
- **Fetch services from `POST_INIT` on.** Earlier, another module may not have
  registered yet; `rest-api` grabs its services on `POST_INIT` for that reason.
- An application's event listeners cannot listen to `INIT_EVENTS`: they are
  only subscribed on `POST_INIT`
  ([service loading](/.agents/context/modules/service-loading.md#events-listeners)).

Every lifecycle event carries the service container, the arguments and the
environment (`getServiceContainer()`, `getArguments()`, `getEnv()`).

## Writing an event

In the module's `src/events.ts` (simplified from `packages/builder/src/event.ts`):

```ts
export enum BUILDER_EVENTS {
  BEFORE_ALL_TASKS = '@builder/BUILDER_EVENTS/BEFORE_ALL_TASKS',
}

export class BuilderBeforeAllTasksEvent extends AbstractWritableEvent<BUILDER_EVENTS, Payload> {
  constructor(config: Config, tasks: Tasks) {
    super(BUILDER_EVENTS.BEFORE_ALL_TASKS, { config, tasks });
  }
  getConfig() { return this.getWritablePayload().config; }
  setConfig(config: Config) { this.getWritablePayload().config = config; return this; }
}
```

- Names are `@<module>/<ENUM>/<NAME>` and never change once published.
- `AbstractEvent` exposes a frozen payload through getters.
  `AbstractWritableEvent` adds a writable copy: the emitter **reads the values
  back from the event** after emitting, which is how a listener changes what
  the module does next (a path, a config, the process to run). Use it for
  `PRE_`/`BEFORE_` events whose values the module is about to use.
- Emit with `eventManager.emit(event.getType(), event)` when the event is read
  back, or `eventManager.emit(...MyEvent.getParams(args))` when it is not.
- Emit an event around each step a listener could reasonably want to observe
  or alter; this is the extension mechanism, in place of options and
  subclassing.

Procedure: [add-module-event](/.agents/skills/add-module-event/SKILL.md).

## Related

- [framework/kernel.md](/.agents/context/framework/kernel.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
