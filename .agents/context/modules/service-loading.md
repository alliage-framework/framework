---
name: modules-service-loading
description: 'How an application''s classes become services: config/services.yaml globs, the @Service decorator, the generated types of the service names, the compiled list of files read outside of development, and events listeners loaded by events-listener-loader.'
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

## The generated types

`src/types.ts`. In the `development` environment, once the services are
registered, the loader writes `<basePath>/alliage-services.d.ts`:

```ts
export {};

declare module '@alliage/di' {
  interface ServiceRegistry {
    "greeter": InstanceType<typeof import("./services/Greeter.js").default>;
  }
}
```

It is what makes `service('greeter')` and `getService('greeter')` compile and
carry their type for the services of the application, as
`alliage-modules.d.ts` does for those of the modules
([the registries](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries)).

- **Generated at run time, not derived by the compiler**: a decorator cannot
  add a name to an interface, and which files hold a service is only known
  once the patterns were searched and the files imported.
- **Written when the application starts in development** — a run, a build, an
  installation — so a new service is typed as soon as the application is
  restarted, which `--watch` does by itself; `alliage:build` writes it before
  the `typescript` task compiles. Never elsewhere: production must not write
  in its sources.
- **In the directory of the services** (`src` under `--use-typescript`), so
  that the `include` of the application's `tsconfig.json` already covers it:
  no setup, where a file at the root would have to be added to every existing
  project. `tsc` does not copy it to `dist`. The search ignores
  `alliage-services.*`, the compiled list included.
- **A file that would not change is not written** (`tsx watch` and editors
  see no change), and a directory without services gets none — a development
  command run by Node.js looks in `dist`, which may not exist yet.
- Each name gets `InstanceType<typeof import(file).default>`: the class the
  file exports, with the extension of the JavaScript it compiles to
  (`.ts` → `.js`), which is how TypeScript resolves a source file. A class
  declaration's type does not depend on its decorator, so a service naming
  another one, in both directions, is no cycle.
- A constructor replaced by a `BEFORE_ONE` listener is still typed as the
  class of the file.
- It is derived data to **commit**, like `alliage-modules.d.ts`: a fresh
  checkout type-checks before anything ran.

The typescript integration suite compiles a service injected by name with
`tsc`, and one injected under the wrong type, which must fail.

## The compiled list

Finding the files has a price at each start: `glob` to load (about 14 ms) and
the directory to search. So the list can be **compiled to JavaScript by the
build**, and is what is read outside of development — the counterpart of
[the compiled configuration](/.agents/context/modules/configuration.md#the-compiled-version),
with the same rules where they apply.

```js
// dist/alliage-services.mjs
import * as file0 from "./processes/MainProcess.js";
import * as file1 from "./services/Greeter.js";

export default [
  ["processes/MainProcess.js", file0],
  ["services/Greeter.js", file1],
];
```

- **`ServiceCompiler`** (`src/compiler.ts`), the `service_compiler` service.
  The loader gives it the patterns it searched with (`paths` and `exclude`,
  after `BEFORE_ALL`, so with what a listener changed), and
  `compile(basePath)` writes the list of the files they match in a directory,
  returning its path. The [`services` build task](#the-build-task) calls it.
- **The directory is an argument**, unlike for the configuration: the build
  of a TypeScript application runs with `--use-typescript`, so the `basePath`
  of its own process is `src`, while the list must be the one of `dist`, once
  `tsc` wrote it. What was loaded by the build is not what production loads,
  and nothing in the build process knows the other directory. Hence
  `basePath: dist` in the parameters of the task, and **the task after the
  one that compiles the sources**.
- **The file sits in the directory it lists**, `<basePath>/alliage-services.mjs`,
  which is where the loader looks: no second directory to configure and keep
  in step, the imports are relative and survive a move of the directory, and
  `src` never has one in a TypeScript application. The name is in one place,
  `ServiceCompiler.getFilePath()`. The search ignores that file, in case a
  pattern matches it.
- **It imports the files statically** rather than listing paths for the
  loader to import: what an application loads is then one module graph that
  a bundler can follow. The loader takes, for each file, the module the list
  imported.
- **Every matched file is listed**, with or without a service: the compiler
  imports nothing to find out (it would execute the application's files a
  second time, next to the sources the build loaded), and a compiled
  application imports exactly what a search would.
- **Which one is used** is decided on `INIT`: the search in the `development`
  environment; elsewhere the compiled list **when it exists**, the search
  otherwise — an application that was not built still starts. The events
  (`BEFORE_ALL`, `BEFORE_ONE`…), the logs and the registration are the same
  either way; only the patterns a `BEFORE_ALL` listener sets have no effect
  on a list already compiled.
- **An empty list is refused** (`ServiceCompilationError`): a wrong directory,
  or the task run before the sources are compiled, would otherwise give an
  application that starts in production without any service.
- **The compiled list wins over a file added since**: outside of development,
  a new service needs a build.
- `glob` is imported where the directory is searched, and so it is in the
  `copyFiles` procedure of `module-installer`, for the reason
  [`yaml` is](/.agents/context/modules/configuration.md#the-compiled-version).
  Measured on an application of the core modules, a production start goes
  from about 187 ms to 170 ms with the configuration compiled, and to 156 ms
  with the services as well.
- The templates of `dists/` do not list the `services` task either, until
  they pin a version that has it.

### The build task

`services` (`params.basePath`), a
[task of the builder](/.agents/context/modules/builder.md#tasks) that this
module contributes itself: `ServicesTask` (`src/task.ts`), registered as the
`services_task` service.

- **It is not in the builder**, which would then depend on `service-loader`
  and force it on every application that builds. A task belongs to the module
  whose work it does, as the `typescript` one does.
- **But `service-loader` is loaded in production, where the builder is not
  installed**, and a task extends the builder's `AbstractTask`. So
  `src/task.ts` is the only file importing `@alliage/builder`, and the module
  imports it **dynamically, on `PRE_INIT` of a build** (`handlePreInit`,
  `INITIALIZATION_CONTEXT.BUILD`): a `run` or an `install` never tries. A
  build without the builder (`ERR_MODULE_NOT_FOUND` naming
  `@alliage/builder`) registers nothing; any other failure of the import is
  thrown.
- `@alliage/builder` is therefore an **optional peer dependency**
  (`peerDependenciesMeta`), mirrored in `devDependencies` — the only one
  among the modules — and is **not** in `alliageManifest.dependencies`: it
  does not have to be a module of the application.
- Neither `ServicesTask` nor anything of `src/task.ts` is exported by
  `src/index.ts`: a static export would import the builder with the module.
  Registered in a handler, the service has no typed name
  ([why](/.agents/context/modules/module-anatomy.md#the-module-class)).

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
