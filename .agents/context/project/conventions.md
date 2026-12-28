---
name: project-conventions
description: 'The house rules visible in the code: ESM and .js imports, decorators, public API stability, peer dependencies, formatting per package, lint scope, commits.'
---

# Conventions

Rules the existing code follows consistently. Each has a reason; breaking one
usually breaks an application rather than a test.

## ESM everywhere, one exception

Every package is ESM (`"type": "module"`, `module` and `moduleResolution`
`NodeNext` in `tsconfig.base.json`). **Relative imports carry the `.js`
extension** (`import { Kernel } from '../kernel/index.js'`), including
directory imports, which must name `index.js`. A missing extension compiles in
some setups and then fails at runtime in a real application.

`@alliage/create-app-cli` is the exception: CommonJS, no extensions
([why it differs](/.agents/context/distribution/create-app-cli.md)).

## Decorators

The decorators exported by the modules are written against the **standard
(TC39) decorators**: `@Get`/`@Post`… of `@alliage/webserver` use
`context.addInitializer`, which legacy decorators do not provide. `tsconfig.base.json`
therefore does not enable `experimentalDecorators`, and must not.

The same holds for applications: the `tsconfig.json` that `@alliage/typescript`
copies into an application (`packages/typescript/base-files/tsconfig.json`)
and the ones of the templates in `dists/` leave `experimentalDecorators`
commented out, and target `ES2022` so that `tsc` downlevels decorator syntax
Node.js cannot parse. Keep the two in agreement
([typescript](/.agents/context/modules/typescript.md#the-base-tsconfig)).

## Public API

A module's public surface is more than its exported classes:

- **event names** (`@process-manager/PROCESS_EVENT/PRE_EXECUTE`) — written
  once, in the class of the event, and what its listeners are stored under.
  Each module's `events.test.ts` pins them;
- **service names** registered in the container (`event_manager`,
  `web-process`, `rest-engine`…), and the type each one has through the
  module's `provides`
  ([definitions and the registries](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries));
- **configuration file names and keys** (`config/webserver.yaml`, `port`);
- **process and build task names** (`web`, `rest:dump-schema`, `typescript`);
- **log scopes** (`config-loader`, `webserver.request`) and the messages and
  fields a module logs at `info` and above — applications filter on the first
  in `config/logger.yaml` and alert on the others
  ([logging](/.agents/context/modules/logging.md#writing-logs-in-a-module));
- the **`alliageManifest`** of `package.json`.

Renaming any of them is a breaking change even though TypeScript stays green.
When one changes, the packages built on it, the templates in `dists/` and the
website concept pages and tutorials change in the same pull request.

## Dependencies

- An Alliage module needed at runtime is a `peerDependency` (the application
  installs it, so there is exactly one copy and `instanceof` checks hold),
  mirrored as a `devDependency`. Third-party libraries are `dependencies`.
- Internal ranges are always `workspace:^`.
- A package imports only what its own `package.json` declares.

Reasons and mechanics: [workspace](/.agents/context/architecture/workspace.md).

## Formatting

`.prettierrc`: single quotes, 100 columns, trailing commas, semicolons. There
is **no format check in CI**, and not every package follows it:
`packages/rest-api` (and its integration suite, `integration-tests/rest-api`) and the templates of
`dists/` use double quotes. Format the files you create or substantially
rewrite; in an existing file match what is there and do not reformat the rest —
it buries the change in the diff.

## Lint

One `eslint.config.js` at the root. Test files (`**/__tests__/**`,
`**/integration-tests/**`) have `no-explicit-any`, `no-unsafe-function-type`,
`no-require-imports` and `prefer-const` turned off, because the former `core`
and `web` repositories never linted their tests. Not linted at all: `dists/`
and `website/`. Unused variables are allowed
when prefixed with `_`. In `packages/rest-api`, importing `@orpc/*` is an error
outside `src/engine/orpc/`
([why](/.agents/context/web/rest-api.md#orpc-stays-behind-an-interface)).

## Tests sit next to the code

`src/**/__tests__/*.test.ts`, Vitest with globals. A module's `index.ts` is
tested through its event handlers with a mocked container; anything that only
shows in a running application goes to an integration suite
([testing](/.agents/context/project/testing.md)).

**Both, not one or the other**: every change of behaviour is also covered by
a test that runs a real application, directly or through a scenario that
already goes through it
([why and how](/.agents/context/project/testing.md#every-change-is-covered-end-to-end)).

## Commits and branches

Conventional Commits (`feat(webserver): …`, `fix: …`, `chore(release): …`) —
the changelogs are generated from them. `beta` is the default branch and the
one pre-releases are cut from; `main` is reserved for stable releases
([releasing](/.agents/context/project/releasing.md)).

## Related

- [architecture/workspace.md](/.agents/context/architecture/workspace.md)
- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
- [project/engineering-principles.md](/.agents/context/project/engineering-principles.md)
