---
name: project-monorepo-origin
description: 'Where each directory came from, what was renamed on import, how the history and tags were carried over, and what still lives in the old repositories.'
---

# Where this repository comes from

Until the end of 2026 Alliage lived in nine repositories of the
`alliage-framework` organization. They were merged into this one — formerly
the repository of `@alliage/framework` alone — with their history rewritten
under their new path. Knowing this explains several oddities.

| Path here | Former repository | Branch imported |
|---|---|---|
| `packages/framework` | `framework` (this one, moved in place) | `beta` |
| the ten core modules | `core` | `beta` |
| `packages/webserver*` | `web` | `beta` |
| `packages/rest-api`, `typescript`, `sandbox`, `create-app-cli` | same name | `beta` |
| `dists/` | `dists` | `main` |
| `website/` | `alliage-framework.github.io` | `main` |
| `integration-tests/core`, `integration-tests/web` | the `integration-tests` of `core` and `web` | — |

## What explains what

- **Two directories do not match their old name.** `dependency-injection`
  became `di` and `configuration-loader` became `config-loader`, to match the
  npm names. Event names kept the old prefix on purpose — they are public API:
  `@configuration-loader/CONFIG_EVENTS/LOAD`.
- **Styles differ between packages** (quotes, test organisation) because each
  repository had its own setup
  ([formatting](/.agents/context/project/conventions.md#formatting)).
- **Version lines differ** (`0.1.0-beta.x` for core and web, `1.0.0-beta.x`
  elsewhere), hence the [release groups](/.agents/context/project/releasing.md#release-groups).
- **`git log` and `git blame` reach the original commits**, but a file's
  history before the import is under its new path only (`git log --follow`
  across the two renamed directories).
- **Commit hashes referenced in old changelogs** point to the old
  repositories, not to this one.

## Tags

Tags of the imported repositories are namespaced `<repository>@<version>`
(`rest-api@1.0.0-beta.14`, `core@0.1.0-beta.8`); `v*` tags are the former tags
of `@alliage/framework`. The **latest** tag of each release group points to the
commit where the import was completed, not to the original release commit:
otherwise the first changelog of each group would have listed the entire
history of every other imported repository, none of which is an ancestor of
that tag. Older tags point to the original commits.

They were created by a one-off workflow, `import-release-tags.yml`, which was
deleted once it had run: the history has it. It also created the baseline tags
of the groups that were created here and never released
([release groups](/.agents/context/project/releasing.md#release-groups)).

## What still depends on the old repositories

- Published versions of `@alliage/create-app-cli` up to `1.0.0-beta.3` clone
  the old `dists` repository
  ([create-app-cli](/.agents/context/distribution/create-app-cli.md)).
- `https://alliage-framework.github.io` is served from the
  `alliage-framework.github.io` repository, which remains the deployment
  target of the website ([website](/.agents/context/website/overview.md#deployment)).

Nothing else may point to them. The READMEs did for a while, with paths that
had never existed there; `pnpm docs:check` now refuses, in the READMEs and
in the pages of the website, a link to any repository of the organization but
this one and the website's
([links in the READMEs](/.agents/context/project/agent-docs.md#links-in-the-readmes)).

## Related

- [project/releasing.md](/.agents/context/project/releasing.md)
- [architecture/packages.md](/.agents/context/architecture/packages.md)
