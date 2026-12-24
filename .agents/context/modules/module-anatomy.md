---
name: modules-module-anatomy
description: 'The shape every module package shares: the module class and its two base classes, file layout, the alliageManifest, base-files, and what makes up its public surface.'
---

# Anatomy of a module package

Open `packages/parameters-loader` (the smallest) or `packages/builder` (a
typical one) next to this leaf.

## The module class

`src/index.ts` **default-exports** the module class — that is what the
[kernel](/.agents/context/framework/scripts.md#how-modules-are-imported)
instantiates — and re-exports the public API (`export * from './events.js'`…).

Two base classes:

| Base | Implement | Used by |
|---|---|---|
| `AbstractModule` (`@alliage/framework`) | `getKernelEventHandlers()` → `init` / `install` / `build` / `run` | `di`, `lifecycle`, `error-handler`, `typescript` — what must exist before or outside the lifecycle |
| `AbstractLifeCycleAwareModule` (`@alliage/lifecycle`) | `provides` → service and config definitions; `getEventHandlers()` → the events it listens to, each bound to its handler; `registerServices(container, env)` | everything else |

`AbstractLifeCycleAwareModule` hooks the kernel `init` itself: it registers
the handlers on the event manager and, on `INIT_EVENTS.PRE_INIT`, registers
the services listed in `provides` then calls `registerServices`. A subclass
that overrides `getKernelEventHandlers()` loses all of it.

```ts
export default class BuilderModule extends AbstractLifeCycleAwareModule {
  provides = [config, defineService(TASK_NAME, ShellTask, [instanceOf(EventManager)])];

  getEventHandlers() {
    return [on(BuildEvent, this.handleBuild)];
  }

  handleBuild = async (event: BuildEvent) => { /* … */ };
}
```

Handlers are arrow-function properties: they are called detached. `on()`
checks each one against the class of the event it is bound to. A map of
handlers by event name is still accepted from applications, deprecated
([what is left of it](/.agents/context/modules/lifecycle-events.md#the-name-based-api-being-removed)).

**`provides` is the single description of what a module brings**: each service
is defined once there (name, class, dependencies) and each configuration is
listed by its `defineConfig` value; the base class registers the services and
subscribes the configurations' load handlers, and the generated `alliage-modules.d.ts` of an application reads the same
list to type the name
([definitions and the registries](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries)).
An item is a `ServiceDefinition` or anything with an `eventHandlers` property,
which the base class subscribes: that is how a config definition gets loaded
without `lifecycle` importing `config-loader`. Keep `registerServices()` for
what cannot be a static list (it depends on `env`, or on a condition): what it
registers has no typed name. A module refers to other services by class, never
by name.

## Files

```text
packages/<name>/
  src/
    index.ts          # the module class + re-exports
    events.ts         # event enum(s) and event classes
    config.ts         # CONFIG_NAME, Zod schema, config definition, Config type
    __tests__/
  base-files/         # files copied into the application at install
  package.json        # alliageManifest
  README.md           # user documentation
```

- Events: [lifecycle-events](/.agents/context/modules/lifecycle-events.md#writing-an-event).
- Configuration: [configuration](/.agents/context/modules/configuration.md#declaring-a-configuration).

## The manifest

```json
"alliageManifest": {
  "type": "module",
  "dependencies": ["@alliage/config-loader", "@alliage/di", "@alliage/lifecycle"],
  "environments": ["development"],
  "installationProcedures": {
    "copyFiles": [["base-files/config.yaml", "config/builder.yaml"]]
  }
}
```

Read by the [module installer](/.agents/context/modules/module-installer.md)
when an application runs `alliage-scripts install <package>`:

- `type`: `module`, or `compound` for a package that only pulls other modules
  in and is not registered itself.
- `dependencies`: the modules that must be **loaded before** this one. They
  are installed first and become the `deps` of `alliage-modules.json`. List a
  module here when this one uses its services, listens to its events or needs
  its configuration loaded — typically `di`, `lifecycle`, and `config-loader`
  as soon as there is a `config.ts`.
- `environments`: omit for all environments.
- `installationProcedures.copyFiles`: `[from, to]` pairs, `from` relative to
  the package, `to` to the application. Neither can be absolute or contain
  `..`: the manifest is refused.

Three places must agree, and nothing checks it: `alliageManifest.dependencies`,
`peerDependencies` and `devDependencies`. The former repositories regenerated
the manifest from `devDependencies` in a pre-commit hook; that hook is gone.

`base-files` must be in the `files` of `package.json`, or the published
package cannot be installed.

## Public surface

Event names, service names, the configuration file name and its keys, process
and task names, and the manifest are all API
([conventions](/.agents/context/project/conventions.md#public-api)).

Creating one: [add-module](/.agents/skills/add-module/SKILL.md).

## Related

- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/module-installer.md](/.agents/context/modules/module-installer.md)
- [architecture/workspace.md](/.agents/context/architecture/workspace.md)
