---
name: modules-module-installer
description: 'What alliage-scripts install does: one module or the whole project, the check and the removal, the three phases, the version hash that makes it idempotent, installation procedures (copyFiles, mergeYaml, message) with their state and their revert, the questions before anything destructive, and how modules are resolved.'
---

# Module installer

`packages/module-installer`. It handles `InstallEvent`: `alliage-scripts install`
reads the [`alliageManifest`](/.agents/context/modules/module-anatomy.md#the-manifest)
of packages and makes the application ready to load them. It is limited to the
`development` environment.

## The four modes

One handler (`handleInstall`, `src/index.ts`) parses the arguments and
dispatches:

| Command | Method | Does |
|---|---|---|
| `install <package> [phases]` | `install` | the [phases](#phases) of one module |
| `install` | `installAll` | a nested install script for every Alliage module among the project's packages, then rewrites the types |
| `install [package] --check` | `check` | reads only: lists what is not installed, sets `process.exitCode = 1` if anything is |
| `install <package> --remove` | `uninstall` | reverts the procedures, removes the registration |

The removal is a flag and not a fourth script because a script is a kernel
event: an `uninstall` one would have to exist in the framework and in
`lifecycle` for a single listener.

- **"The project's packages"** (`getProjectPackages`) are the `dependencies`
  and `devDependencies` of `./package.json` plus the `module` of every
  registered entry — a module installed for another one, or by its path, is in
  no `package.json`. What has no manifest is skipped silently.
- **`check` never validates a manifest and starts no script.** It walks the
  manifests' `dependencies` itself (a compound is not registered: only its
  dependencies can be checked) and compares each `hash`. It also compares
  `alliage-modules.d.ts` with what would be generated.
- **`--force`** bypasses the [hash](#idempotence-the-hash). It is passed to
  the next phases of the same module, never to its dependencies.
- **The module name is optional** because `moduleName` has a default (`''`):
  [why that is enough](/.agents/context/framework/scripts.md#parsing-arguments).
  `phases` is the second positional argument, not an option.

## Phases

In order, each one a separate nested run of the install script:

| Phase | Does |
|---|---|
| `dependencies` | checks that every dependency of the manifest is registered or is a resolvable Alliage module (an `Error` otherwise, before anything is installed), then runs the install script for each one |
| `procedures` | runs every installation procedure (see below), one at a time |
| `registration` | for a `module` (not a `compound`), writes the entry in `alliage-modules.json`: `module`, `deps`, `envs`, `hash`, `procedures`, then rewrites [`alliage-modules.d.ts`](#the-generated-types) |

Each phase re-runs `InstallScript` with the remaining phases as arguments, so
the kernel is rebuilt between phases: a module registered by an earlier phase
(or an earlier dependency) is loaded for the next one. Those nested scripts
are created with `is_main_script: false`
([kernel](/.agents/context/framework/kernel.md#the-primitive-container)).
`--yes`, `--no` and `--force` are appended to their arguments
(`runInstallationScript`): each nested script parses them again.

The `dependencies` phase also writes a line on stderr when the manifest names
a dependency the package does not list in its `dependencies` or
`peerDependencies` — the only check of
[the three places that must agree](/.agents/context/modules/module-anatomy.md#the-manifest).
It is one-way on purpose: a peer dependency that is not in the manifest is
legitimate when the load order is already guaranteed by another dependency
(`webserver-express` and `@alliage/di`).

## Idempotence: the hash

`hash` is the MD5 of the installed package's **version**. If the entry in
`alliage-modules.json` already has the current hash, the whole installation is
skipped — nothing is copied again, so a user's edited `config/*.yaml` survives.
A new version re-runs everything, and so does `--force`.

Consequences for this repository:

- the templates commit an `alliage-modules.json` with hashes; they match the
  published versions the templates depend on, and are simply recomputed when
  they do not ([templates](/.agents/context/distribution/templates.md));
- the core integration suite computes the expected hash from
  `packages/lifecycle/package.json`, because all core modules share a version.

A package without `alliageManifest` is silently ignored. One that cannot be
resolved is ignored too — `install` returns without error, because the
templates run it for every package the application adds — but a line on stderr
says that nothing was installed.

## The generated types

`src/modules-types.ts`. Each registration rewrites `./alliage-modules.d.ts`
from the whole `alliage-modules.json`: one `import type ModuleN from '<module>'`
per entry, and an augmentation of `@alliage/di` making `ServiceRegistry` and
`ParameterRegistry` extend `ServicesOf<ModuleN>` / `ParametersOf<ModuleN>`.
It is what types names in an application
([definitions and the registries](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries)).

- It is derived data, committed like `alliage-modules.json`, and written when
  a module is (re)registered or removed, and by every `install` without a
  module name. The hash check above skips it for one module, so the templates
  **commit their own copy**, which must match their `alliage-modules.json`
  ([templates](/.agents/context/distribution/templates.md)) — `install --check`
  is what verifies it.
- It must be in the application's TypeScript project: the `tsconfig.json` of
  `@alliage/typescript` includes it by name.
- An entry registered by a local path is imported by **the file the path
  leads to**, resolved the way the framework imports it (a file, the `main`
  of a directory, an index), relative to the project and with the extension
  of the JavaScript it compiles to (`./src/modules/AppModule.ts` →
  `./src/modules/AppModule.js`), which is what TypeScript resolves. They used
  to be left out, and what the modules of an application provide had no typed
  name. A path that leads nowhere is written as it is: an import TypeScript
  cannot resolve costs that module's names and nothing else. The price of
  typing them: such a module must not name a service or a parameter inside
  its own `provides`
  ([why](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries)).
- The registries are the union over all environments (`envs` is ignored).
- The applications' `tsconfig.json` has `skipLibCheck`, so an import the file
  cannot resolve is not reported; `ServicesOf<any>` is empty so that it costs
  that module's names and nothing else.

## Installation procedures

A procedure is a service extending `AbstractInstallationProcedure`
(`getName()`, `getParamsSchema()`, `proceed(manifest, modulePath, context)`,
`revert(…)`), found with `getAllInstancesOf`. Its name is a key of
`alliageManifest.installationProcedures` and its Zod schema validates that key,
so the manifest schema is the base schema (`src/schemas/manifest.ts`) plus one
optional property per registered procedure. An unknown key is a validation
error (`ManifestValidationError`, with the Zod issues in `errors`).
A module can add its own by registering a service.

They run **one at a time, in the order the container returns them** (a
question may have to be asked), and in the opposite order when reverted.
`proceed` receives the whole manifest: each procedure reads its own key, which
is why the base class cannot type it.

### State

What `proceed()` returns is the procedure's **state**: JSON, stored under
`procedures.<name>` in the module's registration, and given back as
`context.state` at the next installation and at the removal.

The procedures and the registration are two phases, so two nested scripts:
the states wait in a module-level `Map` (`proceduresStates`, `src/index.ts`)
between the two. That works because nested scripts share the process and the
ES module instance (the logger relies on the same thing for
[its exit listener](/.agents/context/modules/logging.md#from-a-call-to-a-line)).
Consequences: running the `procedures` phase alone stores nothing, and the
`registration` phase alone keeps the states of the previous installation.

### The built-in ones

| Name | Does | State | Revert |
|---|---|---|---|
| `copyFiles` (`file-copy/`) | copies `[from, to]` pairs | for each destination, the MD5 of the default file it was installed from | removes the destinations |
| `mergeYaml` (`yaml-merge/`) | merges a fragment into a YAML file of the project | per file, the MD5 of the fragment and the values it replaced | takes out what still equals the fragment, puts the replaced values back |
| `message` (`message/`) | prints a string on stdout | — | — |

The schemas of the first two refuse absolute paths and `..` segments
(`relative-path.ts`): what a package declares stays in its own directory and
in the project's.

**`copyFiles`** keeps a destination that exists, as it always did. It imports
`glob` where it copies, not at the top of the file, for the reason `mergeYaml`
imports `yaml` there (below). The state
is what allows more when a new version changes a default file: a destination
that still is the previous default is replaced, a modified one is shown as a
diff (`src/diff.ts`) and [asked about](#questions). The state is updated to
the new default whatever the answer, so the question is asked once per
default. Without a recorded default (an entry written by an older installer,
by the sandbox, or a file that pre-existed) nothing can be told apart, and the
file is kept silently. Directories are copied when missing and never tracked.

**`mergeYaml`** edits the file through the `yaml` Document API, which is what
keeps comments and formatting. Four things to know before touching it:

- the `yaml` package is imported inside `proceed()` and `revert()`, not at
  the top of the file: this module is loaded in production, where nothing is
  merged and
  [the parser is not wanted](/.agents/context/modules/configuration.md#the-compiled-version);
- whether the file changed is tracked by a flag, never by comparing the
  serialized document with the source: an untouched document does not always
  come back as it was written (an empty file becomes `null`, a multi-line flow
  list is put on one line);
- a fragment whose hash is in the state is not merged again, so that what the
  user removed does not come back at each new version;
- a list written `[]` is switched to block style before items are added to it.

It skips a file that does not exist (a module that is not installed) and
records nothing, so it is tried again. `@alliage/typescript` is its consumer:
[what it merges](/.agents/context/modules/typescript.md#what-the-installation-sets-up).

## Questions

`src/confirm.ts`. Anything that would destroy what the user wrote goes through
`context.confirm(question)`: overwriting a modified file, replacing a value in
a YAML file, removing a modified file. What nobody modified is not asked about
— a default file is replaced or removed, a merged fragment is taken out.

`--yes` / `--no` answer beforehand. Without them the question is asked with
`node:readline`, and **answered "no" when stdin or stdout is not a terminal**:
the templates run `install` from `postinstall`, and the integration suites
have no terminal either. The line then says which flags exist. Never make
"yes" a default, and never add a destructive step that does not ask.

## Removal

`uninstall()`: refuse when a registered module lists this one in its `deps`;
validate the manifest (the validation event gets `REMOVAL_PHASE` as current
phase); revert the procedures; delete the entry and rewrite the types; emit
`ModuleUninstalledEvent`. The dependencies are left alone.

A package that cannot be resolved anymore only loses its registration. That
case is rare in practice: the kernel imports every module of the environment
before any handler runs, so `install --remove` cannot even start once the
package of a development module is gone. Hence the documented order: remove
the module, then the package.

## Resolution

`readPackage()` (`src/project.ts`) locates a package by a path when the
argument starts with `./`, `../` or `/`, and otherwise **from the project
root** (`createRequire(<cwd>/package.json)`), as the framework does to
[import modules](/.agents/context/framework/scripts.md#how-modules-are-imported),
then from the installer's own location, which finds the installer's peers in
the layouts where the project does not see them. A module installed by its
path is registered by that path, a directory: the framework resolves it to
its entry point when it loads it. `alliage-modules.json` and
every `package.json` are read with `fs`, not `require`: its cache would hand
back the object of a previous nested script.

## Events

`InstallationPhasesInitEvent` (the available and default phases can be
changed), `InstallationPhaseStartEvent`, `InstallationSchemaValidationEvent`,
`InstallationPhaseEndEvent`, `ModuleUninstalledEvent`, plus the file copy's own
events. See `packages/module-installer/README.md`. The logger
[narrates](/.agents/context/modules/logging.md#narration) the phases, the
copied files, `Module installed` and `Module uninstalled` from them; what the
procedures do is otherwise printed on stdout (`Copy …`, `Update …`,
`Remove …`).

`PHASES_INIT` has the value `@module-installer/EVENTS/BEFORE_COPY_ALL`, an
obvious leftover — and public API like every
[event name](/.agents/context/project/conventions.md#public-api), so it stays.

## Tests

The unit tests run against a real project in a temporary directory, which
becomes the working directory (`src/__tests__/helpers.ts`): the installer is
about files and resolution, and mocks of `fs` proved nothing. Only
`InstallScript` is mocked, to see which nested scripts are started. The flows
across phases (state, questions, removal) are in
`integration-tests/core/main-scenario`, whose `local-module` is "released" in
new versions by the tests.

## Related

- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
- [framework/scripts.md](/.agents/context/framework/scripts.md)
