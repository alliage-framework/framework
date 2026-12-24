---
name: update-templates
description: Change the application templates of dists/ — sources, config, module list, dependency versions — and verify them against the local packages before they reach users.
when-to-use:
  - A package changed something the templates use (public API, configuration, process or task name)
  - Bumping the Alliage versions a template depends on after a release
  - Adding a file, a script or a module to one or all templates
when-not-to-use:
  - Changing how templates are fetched or copied — that is packages/create-app-cli
  - Changing documentation only — the tutorials are in website/docs
---

# Update the templates

Read first: [templates](/.agents/context/distribution/templates.md),
[application anatomy](/.agents/context/architecture/application-anatomy.md).

Remember what makes this different from other changes: whatever is in
`dists/` on `beta` is what `create-alliage-app` gives users, immediately.

## Steps

1. **Scope.** One template or all three? The three share most of their
   structure; a change to `standard` usually applies to `web` and `rest`.
   Something identical in all of them may belong in `dists/.common`.
2. **Edit** under `dists/<name>/`. Keep it an ordinary application:
   - published version ranges for `@alliage/*`, never `workspace:^`;
   - no path or link into this repository's `packages/`;
   - double quotes, as the existing template sources use.
3. **A module added or removed?** Three places per template:
   `package.json` (`dependencies` for runtime modules, `devDependencies` for
   the `development`-only ones — unless a runtime module lists it in its
   `deps`, as with `module-installer`: it is then loaded in production and
   goes in `dependencies`,
   [why](/.agents/context/architecture/application-anatomy.md#environments)),
   `alliage-modules.json` (entry with `module`,
   `deps`, `envs` from the module's manifest, and the MD5 of its version as
   `hash`), `alliage-modules.d.ts` (regenerate it with `generateModulesTypes`
   of the built `@alliage/module-installer`, from the new `alliage-modules.json`),
   and the module's default file in `config/`
   ([module installer](/.agents/context/modules/module-installer.md#idempotence-the-hash)).
4. **Versions bumped?** Update the ranges in `package.json`, the hashes in
   `alliage-modules.json`, and regenerate the template's `yarn.lock` with
   Yarn 1 (`yarn install` in a copy of the template) — or say explicitly that
   the lockfile was left stale.
5. **Keep the template's own tests in step**: `src/**/__tests__` and
   `integration-tests/main-scenario`. They ship to users as examples.
6. **README of the template** and `dists/README.md` when the commands or the
   feature list change.
7. **Website.** The first application page, the concept pages and the
   tutorials start from these templates and quote their files; check
   `website/docs/getting-started/`, the setup page of each tutorial and the
   pages that show the changed file (`grep -rn "<file name>" website/docs`).
8. **Docs.** The [templates](/.agents/context/distribution/templates.md) leaf
   if the set of templates or what they contain changed, then
   [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm build
pnpm test:dists            # or: pnpm test:dists rest
```

It installs each template with the **local** packages and runs its build and
tests. It does not use the `yarn.lock` and does not go through
`create-alliage-app`; to try the real path, run the built CLI against this
checkout:

```bash
node packages/create-app-cli/dist/index.js rest /tmp/my-api \
  --repoUrl "file://$PWD" --branch "$(git branch --show-current)" --no-install
```

(only committed files are cloned).
