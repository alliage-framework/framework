---
name: architecture-application-anatomy
description: 'What an Alliage application looks like on disk and how the modules find its files: alliage-modules.json, config/, src/ vs dist/, environments, the standard scripts.'
---

# Anatomy of an application

The modules are written against this layout; the templates in `dists/` and the
scenarios of the integration suites are instances of it.

```text
my-app/
  alliage-modules.json   # the modules to load — written by `alliage-scripts install`
  alliage-modules.d.ts   # the types of what they provide, generated with it
  config/
    builder.yaml         # one file per module that has configuration,
    parameters.yaml      # named after the module's CONFIG_NAME
    services.yaml
    webserver.yaml …
  src/                   # TypeScript sources: services, processes, controllers
    alliage-services.d.ts # the types of the names of these services, generated in development
  dist/                  # compiled output, what production runs
    config/              # the configuration compiled by the build, when it has the `config` task
    alliage-services.mjs # the list of the services compiled by the build, when it has the `services` task
  package.json
  tsconfig.json
```

Everything is resolved **relative to the current working directory**:
`./alliage-modules.json`, `./config`, and the `basePath` of `config/services.yaml`.
An application is always run from its root.

## alliage-modules.json

```json
{
  "@alliage/lifecycle": {
    "module": "@alliage/lifecycle",
    "deps": ["@alliage/di"],
    "envs": [],
    "hash": "8d3439bf3f757e19db89288afbcfdd07"
  }
}
```

`module` is what gets imported (a package name or a path), `deps` the modules
that must be loaded first, `envs` the environments it is limited to (empty =
all). `hash` is written by the module installer to know which version was
installed, and so is `procedures`, in the entries of the modules whose
installation left something to remember — which default file a configuration
was copied from, for instance
([module-installer](/.agents/context/modules/module-installer.md#state)).
How the kernel uses the file: [kernel](/.agents/context/framework/kernel.md).

## Environments

`--env=<name>` on any `alliage-scripts` command, `production` by default. It
does three things: filters the modules by `envs`, is passed to every handler,
and becomes the `environment` container parameter. Modules that only make
sense while developing declare `"environments": ["development"]` in their
manifest — `builder`, `module-installer` and `typescript` do.

A module the environment excludes is not imported
([scripts](/.agents/context/framework/scripts.md#how-modules-are-imported)),
so an application starts in production without `builder` and `typescript`
installed: they are `devDependencies` in the templates. **`module-installer`
is still loaded in production**, and is therefore one of their `dependencies`:
the manifests of `service-loader`, `parameters-loader`, `webserver` and
`rest-api` list it in their dependencies, and a dependency is loaded whatever
its `envs`
([kernel](/.agents/context/framework/kernel.md#ordering-and-environments)).
As a `devDependency` it survived `npm ci --omit=dev`, being a peer dependency
of those packages, but not `yarn install --production` (Yarn 1), after which
the application failed on its import.

## src vs dist

Services are loaded by glob from `config/services.yaml`. The templates set

```yaml
basePath: "$(ALLIAGE_TS_SERVICES_BASEPATH?dist)"
```

so production loads compiled files from `dist/`, and `--use-typescript` (which
sets that variable to `src`) loads the sources through `tsx`
([typescript](/.agents/context/modules/typescript.md),
[env variables in config](/.agents/context/modules/configuration.md#environment-variables)).

The configuration follows the same split, without a variable: `config/*.yaml`
in development, `dist/config/*.mjs` elsewhere when the build wrote them
([the compiled version](/.agents/context/modules/configuration.md#the-compiled-version)).

Outside of development, the service loader reads the list of the files from
`<basePath>/alliage-services.mjs` when the build wrote it, instead of
searching the directory
([the compiled list](/.agents/context/modules/service-loading.md#the-compiled-list)).

## The scripts of a generated application

| Script | Command |
|---|---|
| `alliage:install` | `alliage-scripts install --env=development --use-typescript` |
| `alliage:build` | `alliage-scripts build --env=development --use-typescript` |
| `alliage:run` | `alliage-scripts run` |
| `alliage:run:dev` | `alliage-scripts run --env=development --use-typescript --watch` |

`alliage:run <process>` runs a process by name (`main` in the standard
template, `web` in the web ones).

## Related

- [framework/kernel.md](/.agents/context/framework/kernel.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
- [distribution/templates.md](/.agents/context/distribution/templates.md)
