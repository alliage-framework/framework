---
name: modules-dependency-injection
description: 'The ServiceContainer: registering services and parameters, the four dependency kinds, lookup by class, lazy instantiation, freezing, the names modules register and the ServiceRegistry that types them.'
---

# Dependency injection

`packages/di`. Its module creates one `ServiceContainer` during the kernel
`init`, stores it in the primitive container as `service_container`, registers
itself as the `service_container` service and sets the `environment`
parameter.

## Registering

```ts
container.registerService('web-process', WebProcess, [
  parameter('webserver'),                    // a parameter, by path
  instanceOf(AbstractAdapter as Constructor), // the service that is an instance of a class
  allInstancesOf(AbstractController as Constructor), // every such service, as an array
  service('event_manager'),                  // a service, by name
]);
container.addService('event_manager', instance); // an already built object
container.setParameter('webserver', config);
```

The dependencies are passed to the constructor in order. `parameter()` takes a
dotted path (`'webserver.port'`) or a getter function.

Applications declare services with `@Service(name, dependencies)`
([service loading](/.agents/context/modules/service-loading.md)); modules call
`registerService` in `registerServices()`.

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

## The service registry

`ServiceRegistry` (`packages/di/src/dependencies.ts`) is an interface mapping
service names to their types. It is the only place a name is tied to a type:
`getService(name)` returns `ServiceRegistry[name]`, `service(name)` returns a
`ServiceDependency<ServiceRegistry[name]>`, and `registerService` /
`addService` refuse a class or object of another type under a declared name —
so the declaration and the registration cannot drift apart.

A module declares the services it registers by augmenting the interface in
its `src/index.ts`, above the module class:

```ts
declare module '@alliage/di' {
  interface ServiceRegistry {
    [TASK_NAME]: ShellTask;     // a name held in a constant is not repeated
    'web-process': WebProcess;
  }
}
```

- **Every service a module registers gets an entry**; lookups of a declared
  name take no type argument (`getService('event_manager')`, not
  `getService<EventManager>(…)`).
- **It is additive.** Undeclared names keep working: `getService<T>(name)`
  with the type the caller gives, `service(name)` as a `ServiceDependency<any>`
  (`any`, not `unknown`, so that it fits any constructor parameter),
  registration unchecked. Applications are not required to declare theirs.
- **An augmentation only exists in a compilation that includes the module's
  declarations.** A package sees `event_manager` because it imports
  `@alliage/lifecycle` (directly or through another module); an application
  that imports nothing from a module adds it to `types` in its `tsconfig.json`.
  This is also why the entry lives in `index.ts`: it is what `types` and any
  import of the package load.
- `ServiceDependency<T>` carries its type in `__type`, an optional property
  that is never set at runtime.
- The typings are covered by type-level tests
  ([testing](/.agents/context/project/testing.md#unit-tests)).

Public API of the container: `packages/di/README.md`.

## Related

- [modules/service-loading.md](/.agents/context/modules/service-loading.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
