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
2. `pnpm --filter @alliage/rest-api download-openapi-schema` — the schema is
   not committed ([why](/.agents/context/web/rest-api.md#the-generated-openapi-schema)).
3. `pnpm docs:check`, `pnpm lint`, `pnpm build`.
4. `pnpm test:unit` — which fails under 100% coverage
   ([testing](/.agents/context/project/testing.md#unit-tests)) — then the
   coverage upload to Codecov (`fail_ci_if_error` is off, so a missing token
   does not fail the job).
5. `pnpm test:integration`, then `pnpm test:dists`.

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

## Related

- [project/releasing.md](/.agents/context/project/releasing.md)
- [project/testing.md](/.agents/context/project/testing.md)
- [website/overview.md](/.agents/context/website/overview.md)
