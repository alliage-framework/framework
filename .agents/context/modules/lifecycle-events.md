---
name: modules-lifecycle-events
description: 'The event manager and how events are typed from their class, the lifecycle events emitted around each kernel event and their order, when the service container freezes, how a module defines its own events, and what is left of the name-based API.'
---

# Lifecycle and events

`packages/lifecycle`. It turns the four kernel events into an event bus, and
that bus is how modules talk to each other.

## The event manager

`EventManager` (`src/event-manager.ts`), registered as the `event_manager`
service. An event is an object and **its class is the key**:
`on(EventClass, listener)` returns an unsubscribe function, and `emit(event)`
calls the listeners **one after the other, awaiting each**, in registration
order, then returns the event. Since modules are loaded in dependency order, a
module's listeners run after those of the modules it depends on. A listener
that throws stops the emission.

Unsubscribing removes that one subscription and nothing else, however many
times the function is called and whatever was unsubscribed before: each
subscription is stored as a function of its own, never found by a position
remembered at subscription. `emit` goes through a copy of the listeners, so a
listener may unsubscribe (itself included) while it is called: the emission
under way still calls everything that was subscribed when it started.

Nothing maps names to types: the listener is typed from the class it is
subscribed with (`EventListener<InstanceType<C>>`), so there is no registry to
fill, no `declare module` block and no generated file, unlike the names of the
[service container](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries).
That works because a class is a value one imports, where a service name is a
bare string. At run time the listeners are still stored by name: an
`EventClass` is any class with a static `type`, which is the name its events
are emitted under (`getType()`).

`getEventHandlers()`, in a module or an
[events listener](/.agents/context/modules/service-loading.md#events-listeners),
returns a list of bindings, `[on(MyEvent, this.handleMyEvent)]`. The `on()`
helper is the only way to create an `EventBinding`, and it is where the handler
is checked against the event: the list itself is typed loosely
(`EventListener<never>`), which is why a method override needs no return
annotation to be checked.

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

Each of the twelve events has its own class (`PreInitEvent`, `InitEvent`,
`PostInitEvent`, `PreInstallEvent`… `PostRunEvent`), which extends the class of
its phase (`LifeCycleInitEvent`, `LifeCycleInstallEvent`,
`LifeCycleBuildEvent`, `LifeCycleRunEvent`): one subscribes with the former,
and a handler can be typed with the latter to serve a whole phase. They are
written by hand rather than with `defineEvent` because they share those base
classes, which the handlers of every module are typed with.

Consequences:

- **Register services in `registerServices()`**, or at the latest on `INIT`.
  After `POST_INIT` the container is frozen and `registerService` throws.
- **Fetch services from `POST_INIT` on.** Earlier, another module may not have
  registered yet; `rest-api` grabs its services on `POST_INIT` for that reason.
- An application's event listeners cannot listen to `INIT_EVENTS`: they are
  only subscribed on `POST_INIT`
  ([service loading](/.agents/context/modules/service-loading.md#events-listeners)).
  It is an error at startup, not at compile time: a list of bindings does not
  say which events it holds, and a marker on three classes was not worth it.

Every lifecycle event carries the service container, the arguments and the
environment (`getServiceContainer()`, `getArguments()`, `getEnv()`).

## Writing an event

In the module's `src/events.ts`, an event is **declared once**, as a class:

```ts
type BeforeAllTasksPayload = { config: Config; tasks: Record<string, AbstractTask> };

export class BuilderBeforeAllTasksEvent extends defineEvent<BeforeAllTasksPayload>()(
  '@builder/BUILDER_EVENTS/BEFORE_ALL_TASKS',
  { writable: ['config'], frozen: ['config', 'tasks'] },
) {}
```

(In the modules that predate `defineEvent`, the name is still read from the
module's enum, `BUILDER_EVENTS.BEFORE_ALL_TASKS`, so that it is not written
twice while the enum exists. A new event writes its name in the class.)

- `defineEvent` (`packages/lifecycle/src/events.ts`) gives the class a
  constructor taking the payload, a getter per field (`getConfig()`), a
  chainable setter per `writable` field (`setConfig()`), and `getType()` /
  the static `type`. `frozen` fields are frozen by their getter and typed
  read-only: use it for an object or an array that must only change through
  its setter, or not at all.
- **No enum, no payload-by-payload getters, no second declaration**: the name,
  the payload type and the class used to be three things kept in step by hand,
  with a cast in each `getParams` that could lie about the event.
- Names are `@<module>/<GROUP>/<NAME>` and never change once published: they
  are what the listeners are stored under.
- The payload is a type argument given alone (`defineEvent<P>()(…)`): TypeScript
  cannot infer the name and the options next to a type argument that is
  written out.
- **Payload fields cannot be optional** (`P extends Required<P>`; use
  `| undefined`). The accessors are added to the prototype from the keys of
  the payloads the events are built with — the keys only exist as a type at
  definition — so a field left out would have no getter.
- The generated members are properties for TypeScript: a class cannot
  override one with a method (TS2425). Add methods under other names
  (`addConfig()`), reading `getWritablePayload()`.
- A writable event is **read back by its emitter**:
  `const event = await eventManager.emit(new MyBeforeEvent(payload))`, then
  `event.getPath()`. That is how a listener changes what the module does next.
  Use it for `PRE_`/`BEFORE_` events whose values the module is about to use.
- Emit an event around each step a listener could reasonably want to observe
  or alter; this is the extension mechanism, in place of options and
  subclassing.
- Two events of the same shape (`PRE_`/`POST_`) share their payload type, not
  a base class: the abstract event classes the modules used to export are gone.
- A module's `events.test.ts` checks what its declarations say — the name, the
  fields, which are writable or frozen — in one table; the accessors
  themselves are tested once, in `lifecycle`.
- The typing is asserted in `packages/lifecycle/src/__tests__/events.test-d.ts`
  ([type tests](/.agents/context/project/testing.md#unit-tests)).

## The name-based API, being removed

`lifecycle` and the core modules (`config-loader`, `service-loader`,
`module-installer`, `builder`, `process-manager`, `typescript`) declare their
events with a class per event and only use the class-based API. The events of
`webserver` (emitted by `webserver-express` too) and `rest-api` are still enums
plus classes extending `AbstractEvent` / `AbstractWritableEvent` by hand,
without a static `type`: they cannot be subscribed by class yet. Until they
are migrated, the old API stays, deprecated and untyped:

- `eventManager.on(name, listener)` and `emit(name, ...args)` (with
  `Event.getParams()`);
- a map `{ [name]: handler }` returned by `getEventHandlers()`;
- the enums (`INIT_EVENTS`, `CONFIG_EVENTS`…), which the classes of the
  migrated modules read their name from.

Both forms meet in the same listeners, by name, so a module can be migrated
without the modules listening to it. Do not write new code against the old
form. What is left: migrate the web modules, then remove the list above along
with the enums, and update the website, whose pages still teach the old form.

Procedure: [add-module-event](/.agents/skills/add-module-event/SKILL.md).

## Related

- [framework/kernel.md](/.agents/context/framework/kernel.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
