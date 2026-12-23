---
name: modules-dependency-injection
description: 'The ServiceContainer: registering services and parameters, the four dependency kinds, lookup by class, lazy instantiation, freezing, and the names modules register.'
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
  service('event_manager'),                  // a service, by name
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
- **`service(name)` is `any` for now**, and so is `parameter(path)` for a
  name the `ParameterRegistry` does not declare
  ([typed parameters](#typed-parameters)): such a name says nothing about a
  type yet, so they match every parameter and are only checked for count and
  position. The next step of the typesafe DI design types the service names
  from what the modules provide, and the `any` goes away then. Do not default
  a descriptor to `any` elsewhere: `unknown` is the default of
  `Dependency<T>`, and is rejected by a typed parameter.
- A constructor typed as the bare `Constructor` (what service-loader has after
  its events) accepts any `Dependency[]`.
- `@Service` checks with a constraint on the decorated class
  (`new (...args: Injected<D>) => object`), which alone would accept a list
  longer than the constructor; a conditional type on the target rejects it.
- The checks are covered by type-level tests (`*.test-d.ts`,
  [testing](/.agents/context/project/testing.md#unit-tests)).

Applications declare services with `@Service(name, dependencies)`
([service loading](/.agents/context/modules/service-loading.md)); modules call
`registerService` in `registerServices()`.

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
- What the registry does not describe is `any`: an undeclared name, the
  unlisted keys of a loose object, the bracket syntax (`'list[0]'`; `'list.0'`
  is typed). For undeclared names this is **temporary**: they become a
  compile error once the registry is generated for applications. Until then
  an error would break every `parameter('parameters.…')` with no way to
  declare it.
- `getParameter<T>(path)` still overrides the type, for an undeclared name.

An interface is used because it is the one TypeScript construct that can be
added to from outside; do not replace it with a type alias. The types are
asserted in `packages/di/src/__tests__/parameters.test-d.ts`
([type tests](/.agents/context/project/testing.md#unit-tests)).

## How it behaves

- **Lazy singletons.** A service is built the first time it is requested, once.
- **Lookup by class is the extension point.** `allInstancesOf(AbstractProcess)`
  is how the process manager finds processes, the builder its tasks, the web
  process its controllers and middlewares, the module installer its
  installation procedures. A service becomes a process just by extending the
  class and being registered. This is also why each module must exist **once**
  in an application: two copies of `@alliage/process-manager` mean two
  `AbstractProcess` classes and an empty list
  ([peer dependencies](/.agents/context/architecture/workspace.md#internal-dependencies)).
- **Frozen after `POST_INIT`** by the lifecycle module: no registration or
  parameter change afterwards
  ([order of events](/.agents/context/modules/lifecycle-events.md#order-of-events)).
- Errors are specific classes (`UnknownServiceError`, `UnknownParameterError`,
  `CircularReferenceError`, `AlreadyRegisteredError`, `FrozenError`…), all
  extending `ServiceContainerError`.

## Names

Service and parameter names are strings and are public API. Existing ones use
two styles: `snake_case` in the core (`service_container`, `event_manager`,
`typescript_task`) and `kebab-case` with a module prefix in the web packages
(`web-process`, `webserver-express-adapter`, `rest-validator`). A configuration
is a parameter named after its file (`parameter('builder')`).

Public API of the container: `packages/di/README.md`.

## Related

- [modules/service-loading.md](/.agents/context/modules/service-loading.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
