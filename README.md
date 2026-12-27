# Alliage

Monorepo of the [Alliage framework](packages/framework/README.md), gathering what used to live in
separate repositories of the `alliage-framework` organization.

## Getting started

Requires Node.js 20+ and [pnpm](https://pnpm.io) 10.

```bash
pnpm install
pnpm build        # builds every package in dependency order (Nx, cached)
pnpm lint
pnpm test:unit         # all packages; packages must be built first
pnpm test:integration  # builds what is needed, then runs each integration suite
pnpm test              # lint + build + unit tests + integration tests
pnpm test:dists        # scaffolds each template of dists/ with the built packages and tests it
pnpm website:start     # documentation website with live reload
```

To work on a single package:

```bash
pnpm nx build @alliage/webserver          # builds it and what it depends on
pnpm --filter @alliage/webserver test:unit
pnpm nx test:integration @alliage/rest-api
```

Integration tests run real Alliage applications in a sandbox (`@alliage/sandbox`). The suites of
`@alliage/rest-api` and `@alliage/typescript` live in their package; those covering several core or
web modules at once live in `integration-tests/core` and `integration-tests/web`.

Packages depend on each other through `workspace:^` ranges, which pnpm replaces with the real
version when publishing. Shared settings live in `tsconfig.base.json`, `eslint.config.js`,
`.prettierrc` and `vitest.config.ts`; each package only has a `tsconfig.build.json`, a
`tsconfig.json` and a `vitest.config.ts`.

Conventions, architecture notes and pitfalls for contributors, human or AI, start at
[`AGENTS.md`](AGENTS.md): it links to single-topic docs in [`.agents/context`](.agents/context/README.md)
and to step-by-step procedures in `.agents/skills`.

## Layout

| Path | Content | Imported from |
| --- | --- | --- |
| `packages/framework` | `@alliage/framework` | `framework` |
| `packages/{builder,config-loader,di,error-handler,events-listener-loader,lifecycle,logger,module-installer,parameters-loader,process-manager,service-loader}` | Core modules | `core` |
| `packages/{webserver,webserver-express,webserver-sandbox}` | Web modules | `web` |
| `packages/rest-api` | `@alliage/rest-api` | `rest-api` |
| `packages/typescript` | `@alliage/typescript` | `typescript` |
| `packages/{cache,guard,throttler,response-cache}` | `@alliage/cache`, `@alliage/guard`, `@alliage/throttler`, `@alliage/response-cache` | created in this repository |
| `packages/{queue,queue-bullmq,queue-rabbitmq,queue-nats}` | `@alliage/queue` and its adapters | created in this repository |
| `packages/sandbox` | `@alliage/sandbox` | `sandbox` |
| `packages/create-app-cli` | `@alliage/create-app-cli` | `create-app-cli` |
| `dists` | Application templates (`standard`, `web`, `rest`) fetched by `create-alliage-app`. They are not part of the workspace: they depend on the published packages | `dists` |
| `website` | Documentation website (Docusaurus), see its [README](website/README.md) | `alliage-framework.github.io` |
| `integration-tests/{core,web}` | Cross-package integration tests of the core and web modules | `core`, `web` |

Two core packages were renamed on import to match their npm names: `dependency-injection` became
`di` and `configuration-loader` became `config-loader`.

## Releasing

Packages are released by [release groups](nx.json), each with its own version and tag:

| Group | Packages | Tag |
| --- | --- | --- |
| `framework` | `@alliage/framework` | `framework@<version>` |
| `core` | The eleven core modules, always on the same version | `core@<version>` |
| `web` | `@alliage/webserver`, `-express` and `-sandbox`, always on the same version | `web@<version>` |
| `queue` | `@alliage/queue` and its adapters, always on the same version | `queue@<version>` |
| `rest-api`, `typescript`, `sandbox`, `create-app-cli`, `cache`, `guard`, `throttler`, `response-cache` | The package of the same name | `<group>@<version>` |

Releases are started by hand with the **Release** workflow, from `beta` (pre-releases, npm tag
`beta`) or `main` (stable releases, npm tag `latest`). It runs the whole CI, then bumps the versions
of the selected groups, updates their changelogs, commits, tags and publishes to npm. It previews
everything without changing anything unless "dry run" is unchecked.

The same preview can be run locally:

```bash
pnpm nx release prerelease --preid beta --groups=web --skip-publish --dry-run
```

## Tags

Tags of the imported repositories are namespaced as `<repository>@<version>`, for example
`rest-api@1.0.0-beta.14` or `core@0.1.0-beta.8`. The `v*` tags are the former tags of
`@alliage/framework`. The latest tag of each group points to the commit where the import was
completed rather than to the original release commit, so that changelogs start from there.
