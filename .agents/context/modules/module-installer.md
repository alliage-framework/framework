---
name: modules-module-installer
description: 'What alliage-scripts install does: the three phases, the version hash that makes it idempotent, installation procedures (copyFiles), and how modules are resolved.'
---

# Module installer

`packages/module-installer`. It handles `INSTALL_EVENTS.INSTALL`:
`alliage-scripts install <package> [phases]` reads the package's
[`alliageManifest`](/.agents/context/modules/module-anatomy.md#the-manifest)
and makes the application ready to load it. It is limited to the
`development` environment.

## Phases

In order, each one a separate nested run of the install script:

| Phase | Does |
|---|---|
| `dependencies` | runs the install script for each module of the manifest's `dependencies` |
| `procedures` | runs every installation procedure (see below) |
| `registration` | for a `module` (not a `compound`), writes the entry in `alliage-modules.json`: `module`, `deps`, `envs`, `hash` |

Each phase re-runs `InstallScript` with the remaining phases as arguments, so
the kernel is rebuilt between phases: a module registered by an earlier phase
(or an earlier dependency) is loaded for the next one. Those nested scripts
are created with `is_main_script: false`
([kernel](/.agents/context/framework/kernel.md#the-primitive-container)).

## Idempotence: the hash

`hash` is the MD5 of the installed package's **version**. If the entry in
`alliage-modules.json` already has the current hash, the whole installation is
skipped — nothing is copied again, so a user's edited `config/*.yaml` survives.
A new version re-runs everything.

Consequences for this repository:

- the templates commit an `alliage-modules.json` with hashes; they match the
  published versions the templates depend on, and are simply recomputed when
  they do not ([templates](/.agents/context/distribution/templates.md));
- the core integration suite computes the expected hash from
  `packages/lifecycle/package.json`, because all core modules share a version.

A package without `alliageManifest`, or one that cannot be resolved, is
silently ignored — `install` returns without error.

## Installation procedures

A procedure is a service extending `AbstractInstallationProcedure`
(`getName()`, `getParamsSchema()`, `proceed(manifest, modulePath)`), found
with `getAllInstancesOf`. Its name is a key of
`alliageManifest.installationProcedures` and its Zod schema validates that key,
so the manifest schema is the base schema (`src/schemas/manifest.ts`) plus one
optional property per registered procedure. An unknown key is a validation
error (`ManifestValidationError`, with the Zod issues in `errors`).

The only built-in one is `copyFiles` (`src/installation-procedure/file-copy`).
A module can add its own by registering a service.

## Resolution

The package is located with the module installer's own `require.resolve`
(`createRequire(import.meta.url)`), or as a path when the argument starts with
`./`, `../` or `/`. This is resolution **from the installer's location**, not
from the project root — unlike the framework since it
[resolves modules from the project](/.agents/context/framework/scripts.md#how-modules-are-imported).
It has not been aligned; keep it in mind when an install does nothing in an
unusual `node_modules` layout.

## Events

`INSTALLATION_EVENTS`: `PHASES_INIT` (the available and default phases can
be changed), `PHASE_START`, `SCHEMA_VALIDATION`, `PHASE_END`, plus the file
copy's own events. See `packages/module-installer/README.md`.

`PHASES_INIT` has the value `@module-installer/EVENTS/BEFORE_COPY_ALL`, an
obvious leftover — and public API like every
[event name](/.agents/context/project/conventions.md#public-api), so it stays.

## Related

- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
- [framework/scripts.md](/.agents/context/framework/scripts.md)
