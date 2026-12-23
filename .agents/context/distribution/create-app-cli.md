---
name: distribution-create-app-cli
description: 'create-alliage-app: the sparse clone of dists/, its options and defaults, package manager detection, why it is CommonJS, and what only reaches users after a release.'
---

# create-app-cli

`packages/create-app-cli`, binary `create-alliage-app`, used as

```bash
npx @alliage/create-app-cli@beta <dist> <directory>
```

It is not an Alliage module: no manifest, no dependency on the framework.

## What it does

`src/index.ts` parses the arguments; `src/create-app.ts` does the work, so
that it can be tested without a CLI:

1. clones `--repoUrl` at `--branch` into a temporary directory with
   `--depth 1`: a new one made with `mkdtemp` unless `--tempDir` is given
   (what is cloned is then run by the package manager, so on a shared machine
   it must not be a directory with a known name that someone else could
   prepare), and —
   unless `--distsPath` is `.` — `--filter=blob:none --sparse` followed by
   `git sparse-checkout set <distsPath>`, so only the templates are downloaded
   from this repository;
2. checks that `<distsPath>/<dist>` exists and is a direct child of
   `distsPath` (a name such as `../packages` is refused);
3. copies it to the directory, then copies `<distsPath>/.common` over it;
4. removes the temporary clone, even on failure;
5. unless `--no-install`, runs `install` with the first available of `yarn`,
   `bun`, `pnpm`, `npm`. Yarn is first because the templates ship a
   `yarn.lock` and their `postinstall` relies on Yarn
   ([postinstall](/.agents/context/distribution/templates.md#postinstall)).

Defaults: `--repoUrl https://github.com/alliage-framework/framework.git`,
`--branch beta`, `--distsPath dists`. The options exist so that anyone can
point the CLI at their own templates repository.

It requires `git` (2.25+ for sparse checkout) on the user's machine.

## Two speeds of delivery

- **Template content** reaches users the moment it is pushed to `beta`: the
  CLI clones the branch at run time
  ([templates](/.agents/context/distribution/templates.md#everything-here-ships-to-users)).
- **The CLI's own behaviour and defaults** reach users only when a new version
  of this package is published. Versions up to `1.0.0-beta.3` clone the former
  `dists` repository, which is why that repository must stay reachable until
  they are no longer in use
  ([origin](/.agents/context/project/monorepo-origin.md#what-still-depends-on-the-old-repositories)).

When `main` starts carrying stable releases, the default branch here has to
follow.

## Why it differs from the other packages

- **CommonJS** (no `"type": "module"`, relative imports without extension,
  `module: CommonJS` in its `tsconfig.build.json`). It was not migrated to ESM
  with the other packages; nothing in the monorepo depends on that changing.
- Errors are reported by `main().catch(…)`, which prints the message and exits
  with code 1. The previous `try { main() } catch` never caught anything,
  `main` being async — keep the promise handled.

## Tests

- `src/__tests__/create-app.test.ts` builds a real git repository in a
  temporary directory and clones it through a `file://` URL: `git` must be
  available. Only the dependency installation is faked — `command-exists` is
  mocked, and `execSync` is wrapped so that `<manager> install` is recorded
  instead of run while the test's own git commands still execute.
- `src/__tests__/index.test.ts` covers the entry point with `create-app`
  mocked. The CLI runs on import, so each test sets `process.argv`, resets the
  module registry and imports `../index` again.

The entry point calls `yargs(process.argv.slice(2))` rather than using the
`yargs` default export as a ready-made instance: only the CommonJS build of
yargs exposes that singleton, and Vitest loads the ESM build, where the
default export is the factory. The call form works with both.

## Related

- [distribution/templates.md](/.agents/context/distribution/templates.md)
- [project/monorepo-origin.md](/.agents/context/project/monorepo-origin.md)
- [project/releasing.md](/.agents/context/project/releasing.md)
