---
name: modules-lifecycle-events
description: 'The event manager and how events are typed from their class, the lifecycle events emitted around each kernel event and their order, when the service container freezes, how a module defines its own events, and what happens to code still written for event names.'
---

# Lifecycle and events

`packages/lifecycle`. It turns the four kernel events into an event bus, and
that bus is how modules talk to each other.

## The event manager

`EventManager` (`src/event-manager.ts`), registered as the `event_manager`
service. An event is an object and **its class is the key**:
`on(EventClass, listener)` returns an unsubscribe function, and `emit(event)`
calls the listeners **one after the other, awaiting each**, from the highest
[priority](#priorities) to the lowest and in registration order within one,
then returns the event. Since modules are loaded in dependency order, a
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

### Priorities

`on(EventClass, listener, { priority })`, on the event manager and in the
`on()` helper, whose binding carries it. `0` by default; a higher one is
called earlier, a negative one after the default ones.

- **It is for modules that do not depend on each other.** Registration order
  only orders a module after its dependencies; two independent modules
  listening to the same event are ordered by `alliage-modules.json`, that is
  by the order an application happened to install them in. When that order
  matters — what refuses a request must come before what answers it from a
  cache — neither can import the other to say so, and a dependency declared
  only for the order would force one module on the applications that want the
  other.
- **Within a module and its dependencies, leave it out**: the load order
  already says it, and a priority there is a second statement of the same
  thing.
- **A priority a module subscribes with is public API** once published, like
  the name of the event: other modules and applications place themselves
  around it. Write it in the module's leaf and its README, with what it must
  come before and after.
- The listeners are kept in the order they are called in (inserted before the
  first one of a lower priority), so `emit` does not sort. A priority that is
  not a finite number is refused: `NaN` compares to nothing, and the listener
  would silently land where nobody chose.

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
    PreInitEvent      registerServices() of every lifecycle-aware module
    InitEvent         config-loader loads the configs; service-loader loads the app's services
    PostInitEvent     events-listener-loader subscribes the app's listeners
    ── service container frozen ──
    Pre<X>Event
    <X>Event          module-installer / builder / process-manager do their work
    Post<X>Event
```

The init events are emitted inside the script's kernel event, not during the
kernel's `init` — which is why they know the `INITIALIZATION_CONTEXT`.

`PostRunEvent` is the one event of the lifecycle another module emits: the
process manager exits inside its listener of `RunEvent`, and emits it before
([processes](/.agents/context/modules/processes.md#what-this-implies)).

The twelve events are declared like any other, one class each, and are named
`@lifecycle/<PHASE>_EVENTS/<NAME>` (`@lifecycle/INIT_EVENTS/PRE_INIT`).
`LifeCycleInitEvent`, `LifeCycleInstallEvent`, `LifeCycleBuildEvent` and
`LifeCycleRunEvent` are the union of the three classes of a phase: a type to
write a handler serving the whole phase with, not a class to subscribe with.

Consequences:

- **Register services in `registerServices()`**, or at the latest on
  `InitEvent`. After `PostInitEvent` the container is frozen and
  `registerService` throws.
- **Fetch services from `PostInitEvent` on.** Earlier, another module may not
  have registered yet; `rest-api` grabs its services on `PostInitEvent` for
  that reason.
- An application's event listeners cannot listen to the init events: they are
  only subscribed on `PostInitEvent`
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

- `defineEvent` (`packages/lifecycle/src/events.ts`) gives the class a
  constructor taking the payload, a getter per field (`getConfig()`), a
  chainable setter per `writable` field (`setConfig()`), and `getType()` /
  the static `type`. `frozen` fields are frozen by their getter and typed
  read-only: use it for an object or an array that must only change through
  its setter, or not at all.
- **No enum of names, no hand-written getters, no second declaration**: the
  name, the payload type and the class used to be three things kept in step
  by hand, with a cast in each `getParams` that could lie about the event. Do
  not bring an enum back to "group" the names: it is a second declaration.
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

## Code still written for event names

Events used to be subscribed and emitted by name (`on(NAME, listener)`,
`emit(NAME, event)`, `{ [NAME]: handler }` from `getEventHandlers()`), with an
enum of names per module. That API is gone, and TypeScript refuses it. What a
JavaScript application, or one that is not type-checked, still gives is
refused at run time with a message saying what is expected, because the
alternatives are worse: a name given to `on()` would subscribe to nothing in
silence, and a map of handlers would fail on a `forEach` that does not exist.

- `EventManager.on()` throws unless it gets something with a string `type` —
  which also catches an event class written by hand without its static `type`.
- `EventManager.emit()` throws unless it gets an event.
- `AbstractLifeCycleAwareModule` and `events-listener-loader` throw when
  `getEventHandlers()` does not return a list, naming the class at fault.

These checks are validation of what an application provides: keep them.

Procedure: [add-module-event](/.agents/skills/add-module-event/SKILL.md).

## Related

- [framework/kernel.md](/.agents/context/framework/kernel.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
