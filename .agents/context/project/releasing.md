---
name: project-releasing
description: 'Release groups and their tags, the manual Release workflow, why bumps are explicit, how workspace ranges are published, and what never to do by hand.'
---

# Releasing

Releases are made **only** by the manual **Release** workflow
(`.github/workflows/release.yml`), built on `nx release` and configured in the
`release` section of `nx.json`. Procedure:
[release-packages](/.agents/skills/release-packages/SKILL.md).

## Release groups

The groups mirror the repositories the packages came from
([origin](/.agents/context/project/monorepo-origin.md)), so each keeps its own
version line; a package created here (`cache`, `guard`, `throttler`, `response-cache`) has a group of its own:

| Group | Packages | Tag |
|---|---|---|
| `framework` | `@alliage/framework` | `framework@<version>` |
| `core` | `builder`, `config-loader`, `di`, `error-handler`, `events-listener-loader`, `lifecycle`, `logger`, `module-installer`, `parameters-loader`, `process-manager`, `service-loader` | `core@<version>` |
| `web` | `webserver`, `webserver-express`, `webserver-sandbox` | `web@<version>` |
| `rest-api`, `typescript`, `sandbox`, `create-app-cli`, `cache`, `guard`, `throttler`, `response-cache` | the package of the same name | `<group>@<version>` |

Every group is `fixed`: all its packages get the same version, changed or not.
A new package must be added to a group in `nx.json`, or it is never released.

**A group that was never released has no tag, and its first release fails**
at the changelog step (`Unable to determine the previous git tag`), dry run
included: the version is bumped, nothing is published. It is the case of
`cache`, `guard`, `throttler` and `response-cache` until they are released once. What the first release needs is not
settled: `--first-release` is not an input of the workflow, and
`release.changelog.automaticFromRef` was tried and rejected — it makes the
first changelog of the group out of the whole history of the repository.

## What the workflow does

Inputs: the groups (empty = all), the version bump, and *dry run* (on by
default). It runs the whole CI, then:

1. `nx release <bump> [--preid=beta] --skip-publish` — runs `pnpm build`
   (`preVersionCommand`), bumps `version` in the group's `package.json` files,
   writes each package's `CHANGELOG.md`, commits (`chore(release): publish
   [skip ci]`), tags and pushes. A GitHub release is created for the
   single-package groups only — for `core` and `web` it would be created once
   per package with the same tag.
2. `nx release publish --tag=<beta|latest>` — `pnpm publish` for each package.

From `beta` the versions get the `beta` pre-release id and the `beta` npm
dist-tag; from `main`, `latest`. Any other branch is refused.

## Why the bump is explicit

`nx release` could derive the bump from Conventional Commits, but on a
pre-release version it would turn `1.0.0-beta.5` into `1.0.0` on the first
`feat`. So the specifier is an input of the workflow (`prerelease` by default)
and the current version is read from `package.json`
(`currentVersionResolver: disk`), not from tags. Tags are still needed: the
changelog of a group lists the commits since its previous tag, and the release
fails when it cannot find one.

## Workspace ranges

Internal dependencies stay `workspace:^` in git; `pnpm publish` replaces them
with `^<current version>` in the published manifest. This is why `version`
fields must hold the real published version, and why they are never edited by
hand: a wrong value is published as a wrong range in every dependent package.

## Never by hand

- No `nx release` without `--dry-run` outside the workflow, no `npm publish`.
- No manual edit of `version` or `CHANGELOG.md`.
- No tag matching `<group>@<version>` created or moved by hand.

Previewing locally is fine and changes nothing:

```bash
pnpm nx release prerelease --preid beta --groups=web --skip-publish --dry-run
```

## Related

- [project/ci.md](/.agents/context/project/ci.md)
- [project/monorepo-origin.md](/.agents/context/project/monorepo-origin.md)
- [architecture/workspace.md](/.agents/context/architecture/workspace.md)
