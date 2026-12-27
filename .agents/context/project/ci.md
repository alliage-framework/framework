---
name: project-ci
description: 'The GitHub workflows (CI, Release, Website, tag import), what triggers them, and the secrets and settings they rely on.'
---

# CI and workflows

All in `.github/workflows/`.

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` (**CI**) | every push, any branch; also called by Release | two jobs: *Lint, build and test* and *Build the website* |
| `release.yml` (**Release**) | manual, from `beta` or `main` only | runs CI, then versions, tags and publishes — [releasing](/.agents/context/project/releasing.md) |
| `website.yml` (**Website**) | manual, from `beta` only | builds the website and deploys it — [website](/.agents/context/website/overview.md#deployment) |
| `import-release-tags.yml` | manual, one-off | creates the release tags of the imported repositories — [origin](/.agents/context/project/monorepo-origin.md#tags) |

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
| `NPM_TOKEN` | Release | publishing fails |
| `CODECOV_TOKEN` | CI | coverage is not uploaded; the job still passes |
| `WEBSITE_DEPLOY_KEY` | Website | the site is built, the deployment is skipped with a warning |
| `production` environment | Release | the job's environment protection rules, if any are configured |

The Release workflow pushes a commit and tags to the branch with the workflow's
own token; branch protection on `beta` must allow it.

Two rules for these files:

- **Actions are pinned to an exact version** (`uses: actions/checkout@v4.4.0`),
  not to a major one (`@v4`), which moves with every release of the action:
  these jobs hold the npm token, a token that can push, and the website's
  deploy key, so what runs in them changes when this repository says so. A
  version tag is readable but can still be moved by the action's owner; a
  commit SHA is the stricter choice if that ever matters more.
- **A secret is given to the step that needs it** (`env` of the step), never
  to the whole job: installing the dependencies runs code from outside the
  repository.

## Related

- [project/releasing.md](/.agents/context/project/releasing.md)
- [project/testing.md](/.agents/context/project/testing.md)
- [website/overview.md](/.agents/context/website/overview.md)
