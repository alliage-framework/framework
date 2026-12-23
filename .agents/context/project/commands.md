---
name: project-commands
description: 'Install, build, lint, unit/integration/template tests, website, docs check; how to target one package.'
---

# Commands

pnpm workspace + Nx. Node.js 20+ and pnpm 10 (the exact pnpm version is pinned
by `packageManager` in the root `package.json`). Run from the repo root unless
a `--filter` says otherwise.

## Setup

```bash
pnpm install                                              # every workspace package, website included
pnpm --filter @alliage/rest-api download-openapi-schema   # once; see below
```

`@alliage/rest-api` does not build without a generated, uncommitted schema:
[why](/.agents/context/web/rest-api.md#the-generated-openapi-schema). The
download needs network access to `spec.openapis.org`.

## Checks

```bash
pnpm build             # nx run-many -t build on packages/*, dependency order, cached
pnpm lint              # ESLint, whole repo (lint:fix applies fixes)
pnpm test:unit         # Vitest, every package, with coverage (fails under 100%)
pnpm test:integration  # builds what is needed, then each integration suite, one at a time
pnpm test:dists        # scaffolds each template of dists/ with the built packages
pnpm test              # lint + build + unit + integration
pnpm docs:check        # agent docs: front matter, links, index
```

What each tier covers and needs: [testing](/.agents/context/project/testing.md).

## One package

```bash
pnpm nx build @alliage/webserver               # it and what it depends on
pnpm --filter @alliage/webserver test:unit     # or: pnpm vitest run --project webserver
pnpm vitest run packages/di/src/__tests__/index.test.ts
pnpm nx test:integration @alliage/rest-api     # builds first
pnpm nx graph                                  # dependency graph
```

Vitest project names are the directory names under `packages/` (`di`,
`config-loader`, `webserver-express`…), not the npm names.

## The stale-dist trap

Packages import each other through their built `dist` (`main` is
`dist/index.js`), not through sources. After changing package A, rebuild it
before running the tests of anything that depends on A, or those tests run
against the previous build and pass or fail for the wrong reason. `pnpm nx
build <B>` rebuilds B's dependencies; `pnpm test:integration` builds by itself;
`pnpm test:unit` and `pnpm test:dists` do **not**.

## Website

```bash
pnpm website:start   # dev server on port 3000, live reload
pnpm website:build   # static build in website/build; fails on broken links
```

In Claude Code, start it with the `website` entry of `.claude/launch.json` (the
preview tool), not with Bash. It is not part of `pnpm build`.

## Related

- [project/testing.md](/.agents/context/project/testing.md)
- [architecture/workspace.md](/.agents/context/architecture/workspace.md)
- [project/ci.md](/.agents/context/project/ci.md)
