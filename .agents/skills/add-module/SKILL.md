---
name: add-module
description: Add a new Alliage module package to the monorepo — package manifest and alliageManifest, tsconfig and Vitest files, module class, release group, tests and docs.
when-to-use:
  - Creating a new package under packages/ that applications load as a module
  - Splitting a capability out of an existing module into its own package
when-not-to-use:
  - Adding a feature to an existing module — see add-module-event and add-config-option
  - A published helper that is not a module (like sandbox) — follow the package steps and skip the alliageManifest and the module class
---

# Add a module

Read first: [module anatomy](/.agents/context/modules/module-anatomy.md),
[workspace](/.agents/context/architecture/workspace.md),
[packages](/.agents/context/architecture/packages.md#where-does-new-code-go).

Copy from the closest existing module rather than starting empty:
`packages/parameters-loader` (config only), `packages/builder` (config,
events, services).

## Steps

1. **Decide where it sits.** Which modules does it build on? It may depend
   only on packages *below* it
   ([dependency direction](/.agents/context/architecture/packages.md#dependency-direction)).
2. **`packages/<name>/package.json`.** Name `@alliage/<name>`, `"type":
   "module"`, `main`/`module` `dist/index.js`, `types` `dist/index.d.ts`,
   `files` (`README.md`, `LICENSE`, `dist`, and `base-files` if any),
   `publishConfig.access: public`, `repository` with `directory`, and the
   scripts every package has:

   ```json
   "scripts": {
     "build": "rm -rf dist && tsc -p tsconfig.build.json",
     "clean": "rm -rf dist",
     "test:unit": "vitest run"
   }
   ```

   Start `version` at the current version of the release group it joins.
3. **Dependencies.** Each Alliage module it uses: `peerDependencies` **and**
   `devDependencies`, both `workspace:^`, `@alliage/framework` included.
   Third-party libraries: `dependencies`. No tooling — it comes from the root.
4. **`alliageManifest`.** `type: module`, `dependencies` (the modules to load
   first — a subset of the peers), `environments` only if restricted,
   `installationProcedures.copyFiles` for each file of `base-files/`.
5. **Config files.** Copy `tsconfig.build.json`, `tsconfig.json` and
   `vitest.config.ts` from a sibling; set the Vitest project `name` to the
   directory name.
6. **Code.** `src/index.ts` default-exports the class extending
   `AbstractLifeCycleAwareModule`; `events.ts`, `config.ts` as needed.
   Relative imports end in `.js`. Its services are `defineService(…)`
   values listed in `provides`, not `registerService` calls, and it refers to
   the services of other modules by class
   ([definitions and the registries](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries)).
7. **Release group.** Add the package to a group in the `release.groups` of
   `nx.json` — an existing one if it must share its version, otherwise a new
   single-package group with `releaseTagPattern` `<name>@{version}` and
   `changelog.createRelease: github`
   ([release groups](/.agents/context/project/releasing.md#release-groups)).
   A package in no group is never published.
8. **Tests.** Unit tests in `src/__tests__/`, calling the handlers with a
   mocked container. And a scenario, always: a module ships once a real
   application has installed it and used what it offers
   ([why](/.agents/context/project/testing.md#every-change-is-covered-end-to-end),
   [add-integration-test](/.agents/skills/add-integration-test/SKILL.md)).
9. **User documentation.** `README.md` in the package (dependencies,
   installation with `alliage-scripts install`, configuration, events), and a
   `LICENSE`.
10. **Agent docs.** A line in the tables of
    [packages](/.agents/context/architecture/packages.md) and in `AGENTS.md`
    if it changes the map; a leaf if it has design worth explaining; then
    [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm install
pnpm nx build @alliage/<name>
pnpm --filter @alliage/<name> test:unit
pnpm lint && pnpm docs:check
pnpm nx release prerelease --preid beta --groups=<group> --skip-publish --dry-run
```

The dry run must list the new package with the expected version. For a new
group it then stops on `Unable to determine the previous git tag`: the group
needs a baseline tag, on a commit before the package is added that changes
no workflow file. Nothing creates it for you: say so when handing the work
back
([release groups](/.agents/context/project/releasing.md#release-groups)).
