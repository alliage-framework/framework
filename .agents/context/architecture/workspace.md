---
name: architecture-workspace
description: 'pnpm workspace rules: strict node_modules, workspace:^ ranges, peer vs dev dependencies, where shared tooling and configs live, Nx targets.'
---

# The workspace

`pnpm-workspace.yaml` lists `packages/*`, `integration-tests/*` and `website`.
`dists/` is deliberately absent ([templates](/.agents/context/distribution/templates.md)).

## pnpm is strict

A package sees only the dependencies its own `package.json` declares; nothing
is hoisted to the root for packages to borrow. Consequences that came up when
the repositories were merged:

- A package that imports a library must declare it, even if another package
  already does. `@alliage/builder` used Ajv (its validator before Zod) for years without declaring it and
  only worked through hoisting.
- Types count: an exported signature that mentions a type from a transitive
  package fails the build with TS2742. Annotate the return type with a type
  from a declared dependency instead (see
  `packages/webserver-express/src/network/request.ts`).
- A package with a `peerDependency` on a tool (`typescript`, `tsx`) must also
  list it in `devDependencies`, as must the packages that depend on it —
  otherwise pnpm auto-installs *some* version to satisfy the peer, and the
  package silently builds with a different compiler.

## Internal dependencies

```json
"peerDependencies": { "@alliage/di": "workspace:^" },
"devDependencies":  { "@alliage/di": "workspace:^" }
```

- **`workspace:^`, always.** pnpm links the local package and rewrites the
  range to `^<version>` when publishing
  ([releasing](/.agents/context/project/releasing.md#workspace-ranges)).
  A hard-coded version would install the published package from the registry
  instead of the local one.
- **Peer, not regular, for Alliage modules.** The application must end up with
  one copy of each module: the container, the event manager and every
  `instanceof` check (`getAllInstancesOf(AbstractProcess)`) depend on it.
- **Mirrored in `devDependencies`** so that the package is linked for its own
  build and tests.
- **Optional (`peerDependenciesMeta`) for a module imported on demand only**:
  `@alliage/builder` in `service-loader`, which imports it during a build to
  contribute a task and must start without it in production
  ([the build task](/.agents/context/modules/service-loading.md#the-build-task)).
  Not a pattern to reach for: it is what a production module needs to give
  the builder a task.
- The `alliageManifest.dependencies` of a module must be a subset of its peer
  dependencies; nothing checks it here, the module installer only warns about
  it when the module is installed in an application
  ([manifest](/.agents/context/modules/module-anatomy.md#the-manifest)).

## Shared tooling

TypeScript, Vitest, ESLint, Prettier, tsx, Nx and husky are in the **root**
`package.json` only. Packages find the binaries because pnpm puts the root
`node_modules/.bin` on the `PATH` of every script.

| Root file | Per package |
|---|---|
| `tsconfig.base.json` — compiler options | `tsconfig.build.json` (what `build` compiles: `src`, tests excluded) and `tsconfig.json` (editor: adds tests and `vitest/globals`) |
| `vitest.config.ts` — projects and coverage | `vitest.config.ts` — the project (name, globals, include) |
| `eslint.config.js`, `.prettierrc` | none |

Change a shared setting at the root. A package overrides only what differs
(`create-app-cli` sets CommonJS, `rest-api` adds the `DOM` lib and `skipLibCheck`).

## Nx

Nx reads the workspace from pnpm and the targets from each package's
`scripts`; there are no `project.json` files. `nx.json` only adds:

- `build` depends on `^build` (dependencies first) and is cached on the
  package's `src`, manifests and tsconfigs;
- `test:unit` depends on `^build`, `test:integration` on `build` and `^build`;
- the [release configuration](/.agents/context/project/releasing.md).

The root `build` and `clean` scripts are restricted to `packages/*`, so the
website's own `build` script is not part of `pnpm build`.

## Lockfile and build scripts

One `pnpm-lock.yaml`; CI installs with `--frozen-lockfile`. pnpm does not run
dependencies' install scripts unless they are listed in `onlyBuiltDependencies`
in `pnpm-workspace.yaml` (currently `esbuild` and `nx`). The others that
have one are listed in `ignoredBuiltDependencies`: nothing here needs them
(an optional native build, a check of a prebuilt binary, a funding message,
telemetry), and pnpm warns at every install about each one that is in
neither list. A new dependency with an install script goes in one of the two.

## Related

- [architecture/packages.md](/.agents/context/architecture/packages.md)
- [project/conventions.md](/.agents/context/project/conventions.md)
- [project/commands.md](/.agents/context/project/commands.md)
