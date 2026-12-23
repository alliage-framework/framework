---
name: modules-typescript
description: 'The TypeScript module: the typescript build task, how --use-typescript re-executes the command through tsx, --watch, ALLIAGE_TS_SERVICES_BASEPATH, and the base tsconfig trap.'
---

# TypeScript

`packages/typescript`, limited to the `development` environment. It does two
unrelated things, both from the kernel `init` (it extends `AbstractModule`).

## The build task

It registers the `typescript_task` service, a
[builder task](/.agents/context/modules/builder.md#tasks) named `typescript`
with one parameter, `projectPath`. It runs `tsc -p <projectPath>` through the
shell task, with `BEFORE_RUN` / `AFTER_RUN` events (the command is writable).

## --use-typescript

When any `alliage-scripts` command carries `--use-typescript`, the module
**re-executes the same command through `tsx`** and exits with its result:

```text
alliage-scripts run web --use-typescript --watch
  → node_modules/.bin/tsx [watch] --tsconfig=tsconfig.json <alliage-scripts> run web --env=<env>
```

- The child does not receive `--use-typescript`, so it runs normally, with a
  TypeScript loader.
- `--watch` becomes `tsx watch`: the process restarts on change.
- `--ts-project` (default `tsconfig.json`) and `--ts-services-basepath`
  (default `src`) tune it. The latter is exported to the child as
  `ALLIAGE_TS_SERVICES_BASEPATH`, which `config/services.yaml` reads to load
  services from `src` instead of `dist`
  ([src vs dist](/.agents/context/architecture/application-anatomy.md#src-vs-dist)).
- The parent process stops there (`process.exit`), in the middle of the
  kernel `init`: the handlers of the modules loaded after this one, and the
  script's own event, never run in it.

## Binaries

`tsc` and `tsx` are looked up in `./node_modules/.bin/` of the application
(`getBinaryPath`), which is why `typescript` and `tsx` are **peer
dependencies**: the application chooses the versions. A missing binary is an
explicit error. On Windows the `.exe`/`.cmd`/`.bat` variants are tried and the
command is spawned through a shell.

In this workspace that makes `typescript` and `tsx` `devDependencies` of this
package and of every package whose tests run it (`rest-api`)
([why](/.agents/context/architecture/workspace.md#pnpm-is-strict)).

## The base tsconfig

Installing the module copies `base-files/tsconfig.json` to the application's
`tsconfig.json`. That file sets `experimentalDecorators` and
`emitDecoratorMetadata`, while the route decorators of `@alliage/webserver`
are standard decorators and break under `experimentalDecorators`
([decorators](/.agents/context/project/conventions.md#decorators)). The
templates of `dists/` carry their own `tsconfig.json` with both options
commented out, so generated applications are fine; an application that
installs the module by hand and adds the web server gets the incompatible
setting. Treat the two files as needing to agree when touching either.

## Related

- [modules/builder.md](/.agents/context/modules/builder.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
- [distribution/templates.md](/.agents/context/distribution/templates.md)
