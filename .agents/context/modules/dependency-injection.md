---
name: modules-dependency-injection
description: 'The ServiceContainer: registering services and parameters, the five dependency kinds, the check against constructors, service definitions and the generated registries that type names, lookup by class, lazy instantiation, freezing; branches, for the state that follows the execution.'
---

# Dependency injection

`packages/di`. Its module creates one `ServiceContainer` during the kernel
`init`, stores it in the primitive container as `service_container`, registers
itself as the `service_container` service and sets the `environment`
parameter.

## Registering

```ts
container.registerService('web-process', WebProcess, [
  parameter(config),                         // a parameter, by definition or by path
  instanceOf(AbstractAdapter),               // the service that is an instance of a class
  allInstancesOf(AbstractController),        // every such service, as an array
  service('event_manager'),                  // a service, by name (applications only)
  derived(instanceOf(Pool), (pool) => pool.getClient()), // a value made from another dependency
]);
container.addService('event_manager', instance); // an already built object
container.setParameter('webserver', config);
```

The dependencies are passed to the constructor in order. `parameter()` takes a
definition (with an optional selector), a dotted path (`'webserver.port'`) or
a getter function, and carries the type
of the value ([typed parameters](#typed-parameters)).

## The list is checked against the constructor

Each descriptor carries the type of the value the container injects
(`Dependency<T>`, in a property that only exists for the compiler), and
`registerService` and `@Service` require a tuple with one dependency per
constructor parameter, in order, of a type the parameter accepts
(`DepsFor<ConstructorParameters<…>>`). A wrong count, order or type is a
compile error instead of a failure when the service is first built; the list
can be left out only when no parameter is required. Nothing is declared
twice: the constructor is the only source of the types.

- `instanceOf(Class)` is a `Class`, `allInstancesOf(Class)` a `Class[]`; both,
  and `getInstanceOf` / `getAllInstancesOf`, take a `Class` (an abstract
  constructor), so an abstract class needs no cast and the result type is
  inferred.
- `service(name)` is typed from the `ServiceRegistry`
  ([below](#definitions-and-the-registries)), and `parameter(path)` from the
  `ParameterRegistry` ([typed parameters](#typed-parameters)); a name
  neither registry declares is a compile error. Do not
  default a descriptor to `any` elsewhere: `unknown` is the default of
  `Dependency<T>`, and is rejected by a typed parameter.
- `derived(source, derive)` is typed from what `derive` returns, and its
  argument from the source: nothing is written twice.
- A constructor typed as the bare `Constructor` (what service-loader has after
  its events) accepts any `Dependency[]`.
- `@Service` checks with a constraint on the decorated class
  (`new (...args: Injected<D>) => object`), which alone would accept a list
  longer than the constructor; a conditional type on the target rejects it.
- The checks are covered by type-level tests (`*.test-d.ts`,
  [testing](/.agents/context/project/testing.md#unit-tests)).

Applications declare services with `@Service(name, dependencies)`
([service loading](/.agents/context/modules/service-loading.md)); modules list
definitions in `provides`.

## Typed parameters

A parameter gets its type in one of two ways.

**By definition.** A `ParameterDefinition<T>` is a value holding the
parameter's `name` and, for the compiler only, its type. `parameter(definition)`,
`parameter(definition, (value) => value.port)` and `getParameter(definition)`
are typed from it. `defineConfig()` of `@alliage/config-loader` creates one
per configuration
([how](/.agents/context/modules/configuration.md#declaring-a-configuration)).
This is the form modules use.

**By name.** `ParameterRegistry` (`packages/di/src/dependencies.ts`) is an
interface mapping parameter names to their types, from which
`parameter('webserver.port')`, `getParameter('webserver.port')` and
`setParameter('webserver', …)` are typed; `ParameterValue<Path>` is the type
behind them. It only holds `environment: string`: it is meant to be filled
per application, from the modules that application loads, not by the modules
themselves — never add a `declare module '@alliage/di'` block to a module.

- Under a declared name, a path that leads nowhere is a compile error.
  `undefined` is removed from the result: reading a missing value throws
  `UnknownParameterError`, it never returns.
- A name the registry does not declare is a compile error, like a service
  name: the registry is generated for applications from the `provides` of
  their modules, so a missing name is a typo or a module that does not list
  its configuration. The ways out are a non-literal path
  (`parameter(path as string)`, typed `unknown`), an explicit
  `getParameter<T>('name')`, or declaring the name in the application.
- What a declared name does not describe is `any`: the unlisted keys of a
  loose object (every `parameters.…` path by default) and the bracket syntax
  (`'list[0]'`; `'list.0'` is typed).
- `getParameter<T>(path)` still overrides the type, for an undeclared name.

An interface is used because it is the one TypeScript construct that can be
added to from outside; do not replace it with a type alias. The types are
asserted in `packages/di/src/__tests__/parameters.test-d.ts`
([type tests](/.agents/context/project/testing.md#unit-tests)).

## How it behaves

- **Lazy singletons.** A service is built the first time it is requested, once.
- **A failed instantiation is retried.** When a dependency or the constructor
  throws, the error is rethrown unchanged and the service goes back to not
  loaded, so every later lookup fails with the real error. Left in its loading
  state, it would answer `CircularReferenceError` from the second lookup on and
  hide the cause; that error is only for a service requested while it is being
  built.
- **Lookup by class is the extension point.** `allInstancesOf(AbstractProcess)`
  is how the process manager finds processes, the builder its tasks, the web
  process its controllers and middlewares, the module installer its
  installation procedures. A service becomes a process just by extending the
  class and being registered. This is also why each module must exist **once**
  in an application: two copies of `@alliage/process-manager` mean two
  `AbstractProcess` classes and an empty list
  ([peer dependencies](/.agents/context/architecture/workspace.md#internal-dependencies)).
- **`derived` is the one dependency that is not shared.** Its source is
  resolved like any dependency (a service stays a singleton), then the
  function runs **at each injection**: every consumer gets its own value,
  computed once since the consumer itself is built once. It is how a shared
  service hands each consumer something made for it with explicit arguments —
  a logger of a given scope out of the one factory — without a `transient`
  lifetime on the service: there is none, and nothing rebuilds a service.
- **Frozen after `POST_INIT`** by the lifecycle module: no registration or
  parameter change afterwards
  ([order of events](/.agents/context/modules/lifecycle-events.md#order-of-events)).
- Errors are specific classes (`UnknownServiceError`, `UnknownParameterError`,
  `CircularReferenceError`, `AlreadyRegisteredError`, `FrozenError`…), all
  extending `ServiceContainerError`.

## Branches

`packages/di/src/branch.ts`. Services are singletons that capture their
dependencies when they are built, so nothing the container injects can differ
from one request, job or task to the next. What must differ is kept in a
`BranchState`, a value that follows the **execution** instead of the object:

```ts
const bindings = new BranchState<Bindings>({}); // a field of a singleton service

fork(() => {                    // one branch per request
  bindings.set({ requestId });  // this branch, and the ones forked from it later
  return handle();              // every service reached from here reads it with get()
});
```

- `fork(callback)` runs the callback in a new branch, through every `await`
  and callback it starts (`AsyncLocalStorage`, from Node.js itself). A branch
  starts with the values of the one it is forked from; what is set inside
  never reaches that one, nor the branches running beside it.
- Outside any branch, a state holds one value for the whole process.
- `set` is needed besides `fork`: who learns a value is often not who opened
  the branch (a middleware that authenticates the request returns, it does
  not wrap what follows).
- **A value is replaced, never changed in place**: a branch shares its values
  with its forks until one of them sets its own.
- **Scoped services were ruled out.** A service built per branch forces every
  service depending on it to be rebuilt too, against what the framework
  relies on (controllers register their routes when they are instantiated,
  lookups by class are resolved once, the container is frozen); injecting a
  proxy to "the current instance" needs the same `AsyncLocalStorage`, plus an
  indirection on every call.
- It is a state holder and not a base class because a service that needs one
  usually extends something already (`AbstractProcess`, `AbstractMiddleware`…).
- The storage is one per process, not per container, and `fork` is a
  function, not a method of the container: a service forks without having the
  container injected. A state is its own key, so two containers (the nested
  [install scripts](/.agents/context/modules/module-installer.md#phases))
  never read each other's values.
- A callback registered **outside** the branch (a listener added at startup,
  a pooled connection) runs outside it, and a listener of an emitter runs
  where the event is emitted from, not where it was added. Nothing binds one
  to a branch yet: pass it what it needs explicitly, as the request pipeline
  of the web server does for the `close` listener of a response.
- The web server forks one branch per request
  ([logs and the branch of a request](/.agents/context/web/request-pipeline.md#logs-and-the-branch-of-a-request)).

## Names

Service and parameter names are strings and are public API. Existing ones use
two styles: `snake_case` in the core (`service_container`, `event_manager`,
`typescript_task`) and `kebab-case` with a module prefix in the web packages
(`web-process`, `webserver-express-adapter`, `rest-engine`). A configuration
is a parameter named after its file (`parameter('builder')`).

## Definitions and the registries

A module describes each service once, as a value, and lists it in `provides`
([module anatomy](/.agents/context/modules/module-anatomy.md#the-module-class)):

```ts
provides = [
  defineService('web-process', WebProcess, [parameter(config), instanceOf(AbstractAdapter)]),
];
```

`defineService` checks the dependencies against the constructor like
`registerService`, and returns a `ServiceDefinition<'web-process', WebProcess>`.
That one value does two jobs: `container.register(definition)` registers it,
and its type gives the name its type in the applications.

`ServiceRegistry` and `ParameterRegistry` (`packages/di/src/dependencies.ts`)
are the interfaces that map names to types. `service(name)` and
`getService(name)` accept **only** the names of the `ServiceRegistry`.

- **Nobody augments the registries by hand in a module.** They are filled in
  the application by `alliage-modules.d.ts`, which the module installer
  generates from `alliage-modules.json`
  ([module installer](/.agents/context/modules/module-installer.md#the-generated-types)):
  `interface ServiceRegistry extends ServicesOf<Module0>, …`, where
  `ServicesOf<M>` / `ParametersOf<M>` read the `provides` of a module class.
  A hand-written block would state the name and the class a second time, and
  deriving it from the module's own `provides` is a type cycle (TS7022) as
  soon as the module uses a name.
- **Inside a package the registry only holds `service_container`**, so a
  module cannot write `service('event_manager')` or
  `getService('event_manager')`: it uses the class, `instanceOf(EventManager)`
  / `getInstanceOf(EventManager)`. That is the price of names that follow the
  modules an application registers rather than the packages TypeScript sees.
- **The services of an application (`@Service`) are added by a second
  generated file**, `alliage-services.d.ts`, which the service loader writes
  next to them from what it registered
  ([how](/.agents/context/modules/service-loading.md#the-generated-types)):
  a decorator cannot add to an interface, and the names only exist once the
  files are loaded.
- **The modules of an application, registered by a path, are in
  `alliage-modules.d.ts` like the others**, so the rule of the packages holds
  for them too: inside its own `provides`, a module gives its dependencies by
  class or by definition, never by name. There the cycle is real — the
  registry is made of that very `provides` — and TypeScript answers `TS7022`
  on `provides`, then loses every name of the project.
- **What goes through `registerServices()` or `addService()` has no typed
  name**: it is injected by class, or declared by the application itself with
  a `declare module '@alliage/di'` block.
- `ServicesOf` ignores what cannot name a service: a module without
  `provides`, the untouched `provides` of the base class (its names are
  `string`) and `any` (an unresolved import in the generated file), which
  would otherwise open the registry to every name.
- `lifecycle` and `typescript` extend `AbstractModule`, so nothing registers
  their `provides` for them: they list a definition for the types and register
  it themselves (`lifecycle` adds its own `EventManager` instance under the
  name of the definition).
- A config definition is recognised by `kind: 'config'` and a literal `name`;
  it comes from `@alliage/config-loader`, `di` only knows the shape.
- The typings are covered by type-level tests
  ([testing](/.agents/context/project/testing.md#unit-tests)).

Public API of the container: `packages/di/README.md`.

## Related

- [modules/service-loading.md](/.agents/context/modules/service-loading.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
