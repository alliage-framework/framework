---
name: project-ci
description: 'The GitHub workflows (CI, Release, Website), what triggers them, and the secrets and settings they rely on.'
---

# CI and workflows

All in `.github/workflows/`.

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` (**CI**) | every push, any branch; also called by Release | two jobs: *Lint, build and test* and *Build the website* |
| `release.yml` (**Release**) | manual, from `beta` or `main` only | runs CI, then versions, tags and publishes — [releasing](/.agents/context/project/releasing.md) |
| `website.yml` (**Website**) | manual, from `beta` only | builds the website and deploys it — [website](/.agents/context/website/overview.md#deployment) |

## The CI job, in order

1. `pnpm install --frozen-lockfile` — a dependency change without its
   `pnpm-lock.yaml` change fails here.
2. `pnpm docs:check`, `pnpm lint`, `pnpm build`.
3. `pnpm test:unit` — which fails under 100% coverage
   ([testing](/.agents/context/project/testing.md#unit-tests)) — then the
   coverage upload to Codecov (`fail_ci_if_error` is off, so a missing token
   does not fail the job).
4. `pnpm test:integration`, then `pnpm test:dists`.

The job has **service containers** for the brokers the queue adapters are
tested against (a Redis for `queue-bullmq`, a RabbitMQ for `queue-rabbitmq`),
each with a health check so that the tests do not start before it answers,
and passes their addresses in the environment (`REDIS_URL`, `AMQP_URL`,
`NATS_URL`). **NATS is started by a step instead** (`docker run … nats -js`):
JetStream is enabled by an argument of the server, and a service container
cannot be given one. A new adapter adds its broker there
([add-queue-adapter](/.agents/skills/add-queue-adapter/SKILL.md)). The
Release workflow calls this one, so it gets them too.

It runs everything on every push rather than only what a change affects: the
whole job takes a few minutes, and the integration and template tests cross
package boundaries in ways an "affected" computation would have to be trusted
on. The website is built in a second, independent job.

There is no `pull_request` trigger: a pull request from a branch of this
repository is covered by its pushes; one from a fork is not.

## Secrets and settings

| Name | Used by | Missing means |
|---|---|---|
| `NPM_TOKEN` | Release, for the first publication of a package only | a package that was never published is refused; the others do not need it |
| `RELEASE_APP_CLIENT_ID` (a **variable**: a client id is public), `RELEASE_APP_SECRET_KEY` (a secret) | Release | the release job stops when it asks for its token, before versioning anything, dry run included |
| `CODECOV_TOKEN` | CI | coverage is not uploaded; the job still passes |
| `WEBSITE_DEPLOY_KEY` | Website | the site is built, the deployment is skipped with a warning |
| `production` environment | Release | the job's environment protection rules, if any are configured |

**The Release workflow pushes its commit and its tags as the release app of
the organization** (`alliage-ci-cd`), not with the workflow's own token.
`beta` is protected — changes through pull requests only, signed commits —
and a release is one unsigned commit pushed straight to the branch: with the
workflow's token the push is refused (`GH006: Protected branch update
failed`), which is how the first real run ended, after its dry run had
passed — a dry run does not push.

- The job asks for a token of the app (`actions/create-github-app-token`,
  with the client id of the app, read from `vars`, and its private key,
  read from `secrets` — a value stored as one is empty when read as the
  other, and the step then fails saying its input is not set): made for the
  run, for this repository, with `contents:
  write` and nothing else. A dry run asks for it too, which is what tells
  that the secrets are there and that the app is installed here.
- The checkout of the job keeps no credentials (`persist-credentials:
  false`), and the token is given to git through the environment of the one
  step that pushes (`GIT_CONFIG_COUNT`…), never written to the repository —
  the rule below, for a token that can push.
- **The rules of the branch must let the app through, and that is a setting
  of the repository, not of the workflow**: the app in the actors allowed to
  bypass the required pull requests, and nothing requiring a signature from
  it — "Require signed commits" has no exception in a branch protection
  rule, only in a ruleset, where the app is listed as a bypass actor.
  Without it the push is refused as it was with the workflow's token.
- The push is atomic: refused, it leaves neither the commit nor a tag
  behind, the publish step does not run, and the release can be run again.

Two rules for these files:

- **Actions are pinned to an exact version** (`uses: actions/checkout@v7.0.1`),
  not to a major one (`@v4`), which moves with every release of the action:
  these jobs hold the npm token, a token that can push, and the website's
  deploy key, so what runs in them changes when this repository says so. A
  version tag is readable but can still be moved by the action's owner; a
  commit SHA is the stricter choice if that ever matters more.
- **A run without warnings is the baseline**, so that a new one is seen.
  What it took: actions whose runtime the runners still support (GitHub
  annotates every job that uses one built for a retired Node.js — bump the
  pin, after reading `runs.using` and the inputs of the new `action.yml`),
  `plugins: noop` for Codecov, whose plugins look for the reports of tools
  this repository does not have and warn for each, and the two settings of
  the [workspace](/.agents/context/architecture/workspace.md#lockfile-and-build-scripts)
  that keep `pnpm install` quiet, and a command of the framework that
  exists before the build
  ([scripts](/.agents/context/framework/scripts.md#alliage-scripts)). What
  is left: the deprecation notices npm prints when `test:dists` installs the
  templates — `lodash.get` (a dependency of `di`, whose parameter paths use
  its syntax) and `glob` 11 (`module-installer`, `service-loader`) would
  take a change of those packages, `glob` 7 and 10 and `inflight` come from
  the test tools of the templates —, the notice of Vitest about type tests,
  and what the service containers log.
- **A secret is given to the step that needs it** (`env` of the step), never
  to the whole job: installing the dependencies runs code from outside the
  repository.

## Related

- [project/releasing.md](/.agents/context/project/releasing.md)
- [project/testing.md](/.agents/context/project/testing.md)
- [website/overview.md](/.agents/context/website/overview.md)
