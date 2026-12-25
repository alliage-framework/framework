---
name: modules-typescript
description: 'The TypeScript module: the typescript build task, how --use-typescript re-executes the command through tsx, --watch, ALLIAGE_TS_SERVICES_BASEPATH, why the base tsconfig targets ES2022 without legacy decorators, and what its installation sets up in the configuration of the other modules.'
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
  → node <tsx/cli> [watch] --tsconfig=tsconfig.json <alliage-scripts> run web --env=<env>
```

- The child does not receive `--use-typescript`, so it runs normally, with a
  TypeScript loader.
- `--watch` becomes `tsx watch`: the process restarts on change.
- `--ts-project` (default `tsconfig.json`) and `--ts-services-basepath`
  (default `src`) tune it. The latter is exported to the child as
  `ALLIAGE_TS_SERVICES_BASEPATH`, which `config/services.yaml` reads to load
  services from `src` instead of `dist`
  ([src vs dist](/.agents/context/architecture/application-anatomy.md#src-vs-dist)).
- The parent process stops there (`process.exit`) **with the exit status of
  the child** (1 when it could not be started or was ended by a signal) — a
  failed build must fail the command that asked for it — in the middle of the
  kernel `init`: the handlers of the modules loaded after this one, and the
  script's own event, never run in it. No service exists yet either, so the
  module cannot use the logger: when the command could not be started, the
  error is printed with `console.error`, as nothing else would say why.

## Binaries

`tsc` and `tsx` come from the application, which is why `typescript` and `tsx`
are **peer dependencies**: the application chooses the versions. A missing one
is an explicit error.

- `tsc` is looked up in `./node_modules/.bin/` (`getBinaryPath`; on Windows the
  `.exe`/`.cmd`/`.bat` variants are tried) and run by the shell task.
- `tsx` is run **by Node.js itself, without a shell**: `getModulePath('tsx/cli')`
  resolves its entry point from the application and the command is
  `process.execPath <tsx/cli> …`. The binaries of `node_modules/.bin` can only
  be started through a shell on Windows, and a shell would interpret the
  arguments of the command line being forwarded.

In this workspace that makes `typescript` and `tsx` `devDependencies` of this
package and of every package whose tests run it (`rest-api`)
([why](/.agents/context/architecture/workspace.md#pnpm-is-strict)).

## The base tsconfig

Installing the module copies `base-files/tsconfig.json` to the application's
`tsconfig.json`. Two of its settings go together and must not be changed
separately:

- `experimentalDecorators` and `emitDecoratorMetadata` are **commented out**.
  The route decorators of `@alliage/webserver` are standard decorators and
  throw under `experimentalDecorators`
  ([decorators](/.agents/context/project/conventions.md#decorators)).
- `target` (and `lib`) is **`ES2022`**, not `ESNext`. With standard decorators
  and an `ESNext` target, `tsc` leaves the `@decorator` syntax in the emitted
  JavaScript, which Node.js cannot parse: the compiled application dies with
  `SyntaxError: Invalid or unexpected token` on the first decorated class,
  while `--use-typescript` keeps working because `tsx` transforms it. `ES2022`
  makes `tsc` downlevel the decorators.

The file used to enable the legacy decorators with an `ESNext` target, which
compiled but broke the web server's routes; only the templates escaped it by
shipping their own `tsconfig.json`. The templates of `dists/` still carry
their own copy: keep the decorator options and the target of the two in
agreement.

Its `include` lists `src` and `alliage-modules.d.ts`: without the generated
file in the project, no service name type-checks
([the generated types](/.agents/context/modules/module-installer.md#the-generated-types)).

The typescript integration suite covers this — it compiles a `@Service` class
with the copied file and runs the output — and snapshots the copied file, so a
change of `base-files/tsconfig.json` needs the snapshot updated
(`pnpm --filter @alliage/typescript test:integration -u`).

## What the installation sets up

Besides the `tsconfig.json`, the manifest uses the two other
[built-in procedures](/.agents/context/modules/module-installer.md#the-built-in-ones)
for what the README used to ask the user to do by hand:

- `mergeYaml` adds the `typescript` task to `config/builder.yaml` (the builder
  is a dependency, so the file is there) and sets the `basePath` of
  `config/services.yaml` to `$(ALLIAGE_TS_SERVICES_BASEPATH?dist)`. That
  second file belongs to `service-loader`, which is **not** a dependency: the
  merge is skipped when the file does not exist, and tried again at the next
  installation. Replacing the existing `basePath` is a question
  ([questions](/.agents/context/modules/module-installer.md#questions)):
  refused without a terminal, the line printed tells what was not done.
- `message` tells to add `--use-typescript` to the scripts of `package.json`,
  which no procedure edits.

The task is compared as a whole with the items of `tasks`: an application
whose `typescript` task differs from the default one (another `projectPath`)
gets the default one **appended** the first time a version with this manifest
is installed. It is merged once: removed, it does not come back.

The integration suite starts from the default files of the two modules
(`tasks: []`, a plain `basePath`) and builds and runs the application with
what the installation merged. Its `basePath` starts as `dist`, not `src`: the
installation is run by Node.js, which would try to load the TypeScript
services.

## Related

- [modules/builder.md](/.agents/context/modules/builder.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
- [distribution/templates.md](/.agents/context/distribution/templates.md)
