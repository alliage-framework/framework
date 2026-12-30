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
version line; a package created here (`cache`, `guard`, `throttler`, `response-cache`) has a group of its own,
and the queue module shares one with its adapters:

| Group | Packages | Tag |
|---|---|---|
| `framework` | `@alliage/framework` | `framework@<version>` |
| `core` | `builder`, `config-loader`, `di`, `error-handler`, `events-listener-loader`, `lifecycle`, `logger`, `module-installer`, `parameters-loader`, `process-manager`, `service-loader` | `core@<version>` |
| `web` | `webserver`, `webserver-express`, `webserver-sandbox` | `web@<version>` |
| `queue` | `queue`, `queue-bullmq`, `queue-rabbitmq`, `queue-nats`: the queue module and its adapters, which implement its contract | `queue@<version>` |
| `rest-api`, `typescript`, `sandbox`, `create-app-cli`, `cache`, `guard`, `throttler`, `response-cache` | the package of the same name | `<group>@<version>` |

Every group is `fixed`: all its packages get the same version, changed or not.
A new package must be added to a group in `nx.json`, or it is never released.

**A group needs a tag before its first release.** Without one the release
fails at the changelog step (`Unable to determine the previous git tag`), dry
run included. Every group has one today. Those of the groups created here
(`cache`, `guard`, `throttler`, `response-cache`, `queue`) are **baseline
tags**, `<group>@0.1.0-beta.0`: nothing was ever published under them, they
only give the first release a previous tag, as the latest imported tag of the
other groups does
([tags](/.agents/context/project/monorepo-origin.md#tags)).

- **A new group has no tag, and nothing here creates one anymore.** The
  workflow that created the existing ones was a one-off and is gone. A group
  added since needs its baseline tag, `<group>@<the version of its
  package.json>` on a commit that comes before its packages, and how it gets
  it is **not settled**: tags are not made by hand here
  ([never by hand](#never-by-hand)), so the way is a decision of whoever adds
  the group. Bringing the one-off workflow back from the history
  (`git log -- .github/workflows/import-release-tags.yml`) is the path that
  is known to work.
- **A workflow cannot tag a commit that changes a workflow file.** Its token
  is refused (`refusing to allow a GitHub App to create or update workflow …
  without workflows permission`), and that permission cannot be given to it.
  The first run of the import stopped there, on a baseline that was the
  commit adding `cache`, which also edited `release.yml`. The five baselines
  are therefore one commit that changes no workflow file. Check a baseline
  with `git show --stat <commit> -- .github/workflows`.
- The first changelog of such a group lists everything since its baseline, as
  every changelog here lists every commit since the previous tag of its
  group, whatever package it is about.
- A dry run in a clone without the tags fails the same way for every group
  and proves nothing about one of them: fetch them first
  (`git fetch origin --tags --unshallow`; the cloud sessions clone shallow,
  without tags).
- `--first-release` and `release.changelog.automaticFromRef` are not the
  answer: both make the first changelog of the group out of the whole history
  of the repository.

## What the workflow does

Inputs: the groups (empty = all), the version bump, and *dry run* (on by
default). It runs the whole CI, then:

1. `nx release <bump> [--preid=beta] --skip-publish` — runs `pnpm build`
   (`preVersionCommand`), bumps `version` in the group's `package.json` files,
   writes each package's `CHANGELOG.md`, commits (`chore(release): publish
   [skip ci]`), tags and pushes. The commit that is pushed is the one of
   the release app, signed by GitHub
   ([how](/.agents/context/project/ci.md#secrets-and-settings)). A GitHub release is created for the
   single-package groups only — for `core` and `web` it would be created once
   per package with the same tag.
2. `nx release publish --tag=<beta|latest>` — `pnpm publish` for each package.

- **`--skip-publish` is the only answer the first command is given**: it
  answers "no" to the question about publishing, which is the only one
  `nx release` asks. The workflow also passed `--yes` at first; Nx refuses
  the two together (`The --yes and --skip-publish options are mutually
  exclusive`) and stops before doing anything, dry run included — which is
  how the first run of the workflow failed. Nothing of that step can be
  checked without running it: preview the exact command locally
  (`pnpm nx release prerelease --preid=beta --skip-publish --dry-run`, then
  `pnpm nx release publish --tag=beta --dry-run`) after any change to it.

**The publication is always given its groups** (`--groups`, all twelve when
the release is of everything; the workflow reads them in `nx.json`). Without
one, `nx release publish` also publishes what the packages of each group
depend on, as tasks of their own, and those tasks:

- **do not get `--tag`**, so from `beta` they are published as `latest` —
  which is how `@alliage/sandbox` 1.0.0-beta.5 became `latest`, and probably
  how `@alliage/webserver` had no `beta` tag at all;
- **are attempted once per group that needs them**: the second attempt of a
  package published a moment before is refused (`409 … Cannot publish over
  previously staged version`, the registry does not show the version yet, so
  the check that skips a published version does not see it), and the group
  stops there.

A dry run shows it, for whoever reads the tags: `Would publish … with tag
"latest"`, and 112 publications for 27 packages. Count both tags in it.

**The two steps do not fail together.** The first pushes the commit and the
tags, the second talks to npm: when npm refuses the token, the versions are
on the branch, tagged, released on GitHub, and nowhere to be installed —
which is what the first release of the monorepo did, for its 27 packages.
Nothing is undone then, and nothing is bumped again: the workflow has a
**publish only** input, which skips the first step, builds, and publishes
the versions the branch holds. `nx release publish` skips a version npm
already has, so it also finishes a publication that stopped halfway.

## Trusted publishing

**The packages are published with the identity of the Release workflow, not
with a token**: npm's trusted publishing. Each package names its trusted
publisher on npm — this repository, the workflow file `release.yml`, the
`production` environment — and at publication npm exchanges the identity of
the job (an OIDC token, hence `id-token: write`) for a token that lives the
time of the publication. Nothing to store, nothing that expires in a
secret, and a publication from anywhere else is refused.

- **pnpm publishes with the npm of the machine** (`pnpm publish` packs, then
  runs `npm publish`), and it takes npm 11.5.1 or later with Node.js 22.14
  or later: the workflow installs one, pinned, since Node.js 22 comes with
  npm 10.
- **A trusted publisher can only be set on a package that exists.** The
  first publication of a new package therefore goes through `NPM_TOKEN`,
  which npm falls back to when the exchange gives nothing: a granular
  token, short-lived, read and write on the `@alliage` scope, stored for
  that release and removed afterwards. Then give the package its trusted
  publisher. **Such a token only publishes until npm ends direct publishing
  with tokens that bypass two-factor authentication** — announced for
  28 February 2027: from then on, the first publication of a new package is
  a maintainer's, by hand with their second factor, or goes through npm's
  staged publishing.
- **The account that sets the trusted publishers needs two-factor
  authentication**, with a security key or a passkey added on npmjs.com (npm
  no longer takes new authenticator apps, and `npm profile enable-2fa`
  fails), and an interactive `npm login`: the `npm trust` commands answer
  `403` to an account without it, and to a token that bypasses it.
- **Setting it**, with npm 11.15 or later, logged in (`npm login`, with
  two-factor authentication), for one package:

  ```bash
  npm trust github @alliage/<name> --file release.yml \
    --repository alliage-framework/framework --environment production \
    --allow-publish --yes
  ```

  For all of them, a loop over `packages/*/package.json` with two seconds
  between the calls; `npm trust list @alliage/<name>` shows what a package
  has. A package has one configuration: revoke it to change it.
- **A configuration that was never used expires after 48 hours**: set it
  shortly before the release that will use it.
- The three fields are compared as they are written, case included, and the
  file name is the one of the workflow that is *started* (`release.yml`),
  not of one it calls. Renaming the workflow, the environment or the
  repository breaks every publication until the packages are updated.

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
