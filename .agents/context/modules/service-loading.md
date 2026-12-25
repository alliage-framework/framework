---
name: modules-service-loading
description: 'How an application''s classes become services: config/services.yaml globs, the @Service decorator, and events listeners loaded by events-listener-loader.'
---

# Service loading

## service-loader

`packages/service-loader`. On `InitEvent` it reads `config/services.yaml`:

```yaml
basePath: "$(ALLIAGE_TS_SERVICES_BASEPATH?dist)"
paths:
  - "services/**/*"
exclude:
  - "**/__tests__/**/*"
```

globs `paths` under `basePath`, **imports every matching file**, takes its
default export (or the module itself) and registers it when it carries a
service definition:

```ts
@Service('main_process', [service('event_manager'), parameter('parameters.greeting')])
export default class MainProcess extends AbstractProcess { /* … */ }
```

The dependencies are checked at compile time against the constructor of the
decorated class
([how](/.agents/context/modules/dependency-injection.md#the-list-is-checked-against-the-constructor)).
`@Service` returns a subclass holding the name and the dependencies in a
static property; files whose export has no definition are imported and
ignored (logged at `debug`, like each registered service; `Services loaded`
gives the two counts). Events (`BEFORE_ALL`, `BEFORE_ONE`, `AFTER_ONE`, `AFTER_ALL`) let a
listener change the paths, or the name, constructor and dependencies of one
service.

Things that follow from "it imports every file":

- every matching file is **executed** at startup, in every script — keep test
  files and scripts out with `exclude`;
- `basePath` decides whether sources or compiled files are loaded
  ([src vs dist](/.agents/context/architecture/application-anatomy.md#src-vs-dist));
  pointing it at `src` without `--use-typescript` fails on the first `.ts` file;
- the load happens on `INIT`, so these services exist for `POST_INIT`
  listeners and for everything after, but not in another module's
  `registerServices()`.

What a service *is* (a process, a controller, a build task) comes from the
class it extends, found by
[`allInstancesOf`](/.agents/context/modules/dependency-injection.md#how-it-behaves).

## Events listeners

`packages/events-listener-loader`. A service extending `AbstractEventsListener`
returns `[on(EventClass, handler)]` from `getEventHandlers()`; on
`PostInitEvent` the module subscribes them all on the event manager
([how a handler is typed](/.agents/context/modules/lifecycle-events.md#the-event-manager);
a map `{ [eventName]: handler }`, the older form, is
[refused with an explicit error](/.agents/context/modules/lifecycle-events.md#code-still-written-for-event-names)).
It is how an **application** listens to events without writing a module.

Because subscription happens on `PostInitEvent`, a listener bound to one of
the three init events throws at startup (`Events listener can't listen to
events happening during the initialization phase`). Anything that must react
to initialization has to be a module.

## Related

- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
