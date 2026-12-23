---
name: project-testing
description: 'The three test tiers (unit, integration, templates), what each needs built or on the PATH, and the traps of each.'
---

# Testing

| Tier | Command | Runs against | Needs |
|---|---|---|---|
| Unit | `pnpm test:unit` | sources of the package under test, **built `dist` of its dependencies** | dependencies built |
| Integration | `pnpm test:integration` | built packages, inside a real application | builds by itself (Nx) |
| Templates | `pnpm test:dists [name]` | packed tarballs of the built packages, installed with npm | `pnpm build` first, network |

## Unit tests

Vitest, one project per package (`packages/*/vitest.config.ts`), collected by
the root `vitest.config.ts`, which also holds the coverage settings. Globals
are enabled. A module is tested by calling its event handlers with a mocked
service container and event manager — no kernel is started.

- **Coverage must stay at 100%** (statements, branches, functions, lines):
  the thresholds in the root `vitest.config.ts` fail `pnpm test:unit`, and so
  the CI, below that. They are global, measured over `packages/*/src`, so
  coverage only makes sense on the whole run — `--coverage` with a single
  `--project` or file fails the thresholds by construction; the per-package
  `test:unit` scripts run without coverage for that reason. New code comes
  with its tests; a line that genuinely cannot be exercised gets a
  `/* v8 ignore … */` comment saying why, as the existing ones do.
- A package's imports of **other** packages resolve to their `dist`
  ([the stale-dist trap](/.agents/context/project/commands.md#the-stale-dist-trap)).
- `packages/webserver` aliases its own name to `src/index.ts` in its Vitest
  config, because some of its tests import `@alliage/webserver`.
- `packages/rest-api` tests compile TypeScript programs with `ts-morph`; they
  take seconds, need `src/generated/` and an env var set by its Vitest config
  ([rest-api](/.agents/context/web/rest-api.md)).
- `packages/create-app-cli` tests create a real temporary git repository.
- **Type-level tests** are `*.test-d.ts` files in `__tests__`: Vitest only
  compiles them (`typecheck` in `packages/di/vitest.config.ts`), with
  `expectTypeOf` for what must be inferred and `// @ts-expect-error` for what
  must not compile. They have their own `tsconfig.typecheck.json` because the
  regular test files are never type-checked and do not all compile.
  `packages/di` and `packages/service-loader` have some, for the dependency
  lists and the parameter types; a package that needs them copies the two settings.

## Integration tests

Four suites, each a `test:integration` script run by Nx with `--parallel=1`:

| Suite | Covers |
|---|---|
| `integration-tests/core` | the ten core modules together: install, run a process, error display, shell build task |
| `integration-tests/web` | `webserver` + `webserver-express`: controllers, middlewares, a real HTTP round trip |
| `packages/typescript/integration-tests` | the TypeScript build task and `--use-typescript` |
| `packages/rest-api/integration-tests` | validation and the generated OpenAPI specification |

They drive a real application through
[`@alliage/sandbox`](/.agents/context/sandbox/sandbox.md). Traps:

- **Run them through pnpm or Nx**, never with a bare `vitest`: the scenarios
  set `"command": "tsx"`, which is found on the `PATH` only because pnpm adds
  the root `node_modules/.bin`.
- The core suite asserts on the plain text of the commands' output; Nx forces
  colors (`FORCE_COLOR`), so its Vitest config sets `FORCE_COLOR=0`. Keep that
  when adding assertions on output.
- A module used by a scenario must be a `devDependency` of the suite (the
  package for the in-package suites): the sandbox links the suite's
  `node_modules`, and pnpm only puts declared dependencies there.
- They leave nothing behind when they pass; a crash can leave
  `.alliage-sandboxes/` directories (git-ignored) that are safe to delete.

Adding one: [add-integration-test](/.agents/skills/add-integration-test/SKILL.md).

## Template tests

`scripts/test-dists.mjs` packs every package (`pnpm pack`, so `workspace:^`
becomes a real range), copies each template plus `dists/.common` to a temporary
directory, points every `@alliage/*` dependency and an npm `overrides` entry to
the tarballs, runs `npm install`, checks in `package-lock.json` that no Alliage
package came from the registry, then runs the template's `alliage:build`,
`test:unit` and `test:integration`. It is the only check that the templates
still work with unreleased packages
([templates](/.agents/context/distribution/templates.md)).

## What to run before handing work back

`pnpm lint`, the unit tests of the packages you touched (after rebuilding what
they depend on), `pnpm test:integration` when runtime behaviour across modules
changed, `pnpm test:dists` when a template or anything a template uses changed,
and `pnpm docs:check`. Report which ran and which could not.

## Related

- [project/commands.md](/.agents/context/project/commands.md)
- [sandbox/sandbox.md](/.agents/context/sandbox/sandbox.md)
- [project/ci.md](/.agents/context/project/ci.md)
