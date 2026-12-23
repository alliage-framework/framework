# Alliage

Monorepo of the [Alliage framework](packages/framework/README.md), gathering what used to live in
separate repositories of the `alliage-framework` organization.

> **Migration in progress.** Packages install, build, lint and pass their unit tests from the root.
> Integration tests, CI, releases, the application templates and the website are not wired yet.

## Getting started

Requires Node.js 20+ and [pnpm](https://pnpm.io) 10.

```bash
pnpm install
pnpm build        # builds every package in dependency order (Nx, cached)
pnpm lint
pnpm test:unit    # all packages; packages must be built first
pnpm test         # lint + build + unit tests
```

To work on a single package:

```bash
pnpm nx build @alliage/webserver          # builds it and what it depends on
pnpm --filter @alliage/webserver test:unit
```

Packages depend on each other through `workspace:^` ranges, which pnpm replaces with the real
version when publishing. Shared settings live in `tsconfig.base.json`, `eslint.config.js`,
`.prettierrc` and `vitest.config.ts`; each package only has a `tsconfig.build.json`, a
`tsconfig.json` and a `vitest.config.ts`.

`@alliage/rest-api` needs a generated OpenAPI schema that is not committed. Generate it once with
`pnpm --filter @alliage/rest-api download-openapi-schema` before building that package.

## Layout

| Path | Content | Imported from |
| --- | --- | --- |
| `packages/framework` | `@alliage/framework` | `framework` |
| `packages/{builder,config-loader,di,error-handler,events-listener-loader,lifecycle,module-installer,parameters-loader,process-manager,service-loader}` | Core modules | `core` |
| `packages/{webserver,webserver-express,webserver-sandbox}` | Web modules | `web` |
| `packages/rest-api` | `@alliage/rest-api` | `rest-api` |
| `packages/typescript` | `@alliage/typescript` | `typescript` |
| `packages/sandbox` | `@alliage/sandbox` | `sandbox` |
| `packages/create-app-cli` | `@alliage/create-app-cli` | `create-app-cli` |
| `dists` | Application templates (`standard`, `web`, `rest`) | `dists` |
| `website` | Documentation site | `alliage-framework.github.io` |
| `integration-tests/{core,web}` | Cross-package integration tests of the former `core` and `web` workspaces (not wired yet) | `core`, `web` |

Two core packages were renamed on import to match their npm names: `dependency-injection` became
`di` and `configuration-loader` became `config-loader`.

## Tags

Tags of the imported repositories are namespaced as `<repository>@<version>`, for example
`rest-api@1.0.0-beta.14` or `core@0.1.0-beta.8`. The `v*` tags are those of `@alliage/framework`.
