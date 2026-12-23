# Alliage monorepo

Alliage is a minimalist, modular Node.js framework: the framework itself only loads **modules** and
dispatches lifecycle events to them; every feature (dependency injection, configuration, web
server…) is a module. This repository contains the framework, its official modules, the
application templates and the documentation website.

## Commands

Run from the repository root. Node.js 20+ and pnpm 10 (`pnpm install` first).

| Command                       | What it does                                                            |
| ----------------------------- | ----------------------------------------------------------------------- |
| `pnpm build`                  | Builds every package in dependency order (Nx, cached)                   |
| `pnpm lint` / `pnpm lint:fix` | ESLint on the whole repository                                          |
| `pnpm test:unit`              | Unit tests of every package (Vitest projects)                           |
| `pnpm test:integration`       | Builds what is needed, then runs the integration suites one by one      |
| `pnpm test:dists`             | Installs each template of `dists/` with the built packages and tests it |
| `pnpm test`                   | Lint + build + unit + integration                                       |
| `pnpm website:build`          | Builds the documentation website (fails on broken links)                |

For one package:

```bash
pnpm nx build @alliage/webserver                       # builds it and its dependencies
pnpm --filter @alliage/webserver test:unit             # or: pnpm vitest run --project webserver
pnpm vitest run packages/di/src/__tests__/index.test.ts
pnpm nx test:integration @alliage/rest-api
```

Things that are easy to get wrong:

- **Packages import each other through their built `dist`.** After changing package A, rebuild it
  (`pnpm nx build <A>`, or `pnpm build`) before running the tests of a package that depends on A,
  otherwise they run against stale code. Integration tests and `test:dists` always need a build.
- `@alliage/rest-api` needs a generated, uncommitted OpenAPI schema before it can be built:
  `pnpm --filter @alliage/rest-api download-openapi-schema` (see its `CLAUDE.md`).
- Before considering a change done, run `pnpm lint` and the unit tests of the packages you touched;
  run `pnpm test:integration` when the change affects runtime behaviour across modules.

## Layout

```
packages/            published packages (@alliage/*), one directory per package
integration-tests/   cross-package integration suites (core, web), private workspace packages
dists/               application templates fetched by create-alliage-app (NOT in the workspace)
website/             Docusaurus documentation website (workspace package, not in `pnpm build`)
scripts/             repository tooling (test-dists.mjs)
```

### Packages

| Directory                | Package                           | Role                                                                                   |
| ------------------------ | --------------------------------- | -------------------------------------------------------------------------------------- |
| `framework`              | `@alliage/framework`              | Kernel, `AbstractModule`, `alliage-scripts` CLI (`install`, `build`, `run`)            |
| `di`                     | `@alliage/di`                     | Service container and dependency declarations                                          |
| `lifecycle`              | `@alliage/lifecycle`              | Event manager, lifecycle events, `AbstractLifeCycleAwareModule`                        |
| `config-loader`          | `@alliage/config-loader`          | Loads and validates YAML files of the app's `config/`                                  |
| `module-installer`       | `@alliage/module-installer`       | Registers modules in `alliage-modules.json`, runs their installation procedures        |
| `service-loader`         | `@alliage/service-loader`         | Discovers services in the app's sources (`@Service` decorator)                         |
| `parameters-loader`      | `@alliage/parameters-loader`      | Loads `config/parameters.yaml` into the container                                      |
| `process-manager`        | `@alliage/process-manager`        | Processes (`AbstractProcess`) started by `alliage-scripts run <name>`                  |
| `builder`                | `@alliage/builder`                | Build tasks run by `alliage-scripts build`                                             |
| `events-listener-loader` | `@alliage/events-listener-loader` | Registers services as event listeners                                                  |
| `error-handler`          | `@alliage/error-handler`          | Pretty-prints uncaught errors                                                          |
| `typescript`             | `@alliage/typescript`             | TypeScript build task and on-the-fly execution                                         |
| `webserver`              | `@alliage/webserver`              | HTTP abstractions: controllers, middlewares, request/response, adapters                |
| `webserver-express`      | `@alliage/webserver-express`      | Express adapter for `@alliage/webserver`                                               |
| `webserver-sandbox`      | `@alliage/webserver-sandbox`      | Test helper starting a web app in a sandbox and giving an HTTP client                  |
| `rest-api`               | `@alliage/rest-api`               | REST layer on top of webserver: validation and OpenAPI generated from TypeScript types |
| `sandbox`                | `@alliage/sandbox`                | Test helper running a real Alliage app in a temporary directory                        |
| `create-app-cli`         | `@alliage/create-app-cli`         | `create-alliage-app`: scaffolds an app from a template of `dists/`                     |

Dependency direction: `framework` ← `di` ← `lifecycle` ← the other core modules ← `webserver` ←
`webserver-express` / `rest-api`. The exact graph is in each `package.json` (or `pnpm nx graph`).

## How an Alliage application works

- An app has an `alliage-modules.json` at its root listing its modules (`module` to import, `deps`
  to load first, optional `envs`). `alliage-scripts <install|build|run> [--env=...]` creates the
  **Kernel**, which loads those modules in dependency order and triggers the `init` event, then the
  event of the script.
- A module is the default export of the package: a class extending `AbstractModule`
  (`getKernelEventHandlers()`), or, for almost every module here, `AbstractLifeCycleAwareModule`
  from `@alliage/lifecycle` (`getEventHandlers()` + `registerServices()`).
- `@alliage/lifecycle` turns kernel events into finer events (`INIT_EVENTS`, `INSTALL_EVENTS`,
  `BUILD_EVENTS`, `RUN_EVENTS`, each with `PRE_`/`POST_` variants) dispatched by the
  `event_manager` service. Modules communicate through events, not by calling each other.
- Services live in the `service_container` (`@alliage/di`). Modules register theirs in
  `registerServices()`; applications declare theirs with `@Service(...)`.
- Modules read their configuration from `config/<name>.yaml` in the app, validated with a JSON
  schema (`loadConfig(CONFIG_NAME, validators.jsonSchema(schema))` on `CONFIG_EVENTS.LOAD`).

### Conventions of a module package

- `src/index.ts` default-exports the module class and re-exports the public API.
- Events are enums in `src/events.ts`, named `@<module>/<GROUP>/<NAME>`, with event classes
  extending `AbstractEvent` or `AbstractWritableEvent` and static `getParams()` helpers. These
  strings are public API: do not rename them.
- The configuration schema and its `CONFIG_NAME` are in `src/config.ts`; the default file copied in
  the app is in `base-files/`.
- `package.json` has an `alliageManifest`, read by `@alliage/module-installer`:

  ```json
  "alliageManifest": {
    "type": "module",
    "dependencies": ["@alliage/di", "@alliage/lifecycle"],
    "environments": ["development"],
    "installationProcedures": { "copyFiles": [["base-files/config.yaml", "config/builder.yaml"]] }
  }
  ```

  `dependencies` are the Alliage modules that must be loaded before this one. **Keep it in sync by
  hand** with `peerDependencies` (and `devDependencies`): every module listed there must be a peer
  dependency. `environments` restricts the module to some environments (omit for all).

- Alliage packages needed at runtime are `peerDependencies` (the app installs them), mirrored in
  `devDependencies`; third-party libraries are `dependencies`.

## Workspace conventions

- **Internal dependencies always use `workspace:^`**; pnpm replaces it with the real range when
  publishing. Never write a version number for an `@alliage/*` dependency.
- pnpm is strict: a package can only import what its own `package.json` declares. Shared tooling
  (TypeScript, Vitest, ESLint, Prettier, tsx, Nx) lives in the root `package.json` only.
- Packages are ESM (`"type": "module"`, `NodeNext`): **relative imports need the `.js` extension**.
  `create-app-cli` is the exception (CommonJS).
- Decorators are standard (TC39) decorators. Do not enable `experimentalDecorators`.
- Each package has only `tsconfig.build.json` (build), `tsconfig.json` (editor, includes tests) and
  `vitest.config.ts`, all extending or mirroring the root ones. Change shared settings at the root.
- Unit tests are in `src/**/__tests__/*.test.ts`, next to the code, with Vitest (globals enabled).
- Formatting follows `.prettierrc` (single quotes, 100 columns, trailing commas). There is no
  format check in CI: format the files you touch, do not reformat others.
- Commits follow Conventional Commits (`feat(webserver): …`, `fix: …`, `chore: …`).

## Integration tests

They run a real application with `@alliage/sandbox`: a scenario directory (sources, config and
`alliage-sandbox-config.json`) is copied to a temporary `.alliage-sandboxes/` directory, linked to
the `node_modules` of the directory the tests run from, then driven with `sandbox.install()`,
`.build()` and `.run()`.

- `packages/rest-api/integration-tests` and `packages/typescript/integration-tests` test one package.
- `integration-tests/core` and `integration-tests/web` test several modules together; a module
  used by a scenario must be a `devDependency` of that suite's `package.json`.
- They execute the **built** packages and spawn child processes, so they are slower and run one
  suite at a time. Assertions on command output expect no colors.

## Templates (`dists/`)

`standard`, `web` and `rest` are complete applications copied as-is in users' projects, along with
`dists/.common`. They are not workspace members: they depend on the **published** versions and keep
their own `yarn.lock`. Everything in them ships to users, so keep them free of repository-specific
content. `pnpm test:dists [name]` checks them against the local packages; when a package changes
its public API or configuration, update the templates and the website tutorials accordingly.

## Releases

Done only through the manual **Release** GitHub workflow (Nx release), never from a local machine.
Packages are versioned by release group, defined in `nx.json`: `framework`, `core` (the ten core
modules share one version), `web` (the three webserver packages share one version), `rest-api`,
`typescript`, `sandbox`, `create-app-cli`. Tags are `<group>@<version>`.

Do not edit `version` fields or `CHANGELOG.md` files by hand, and do not run `nx release` without
`--dry-run`. Everything is currently in beta, released from the `beta` branch (the default one).
