---
name: distribution-templates
description: 'The application templates of dists/: what they contain, why they are outside the workspace and pin published versions, .common, what ships to users, and how they are tested against local packages.'
---

# Templates (`dists/`)

Three complete applications that `create-alliage-app` copies into a user's
project ([create-app-cli](/.agents/context/distribution/create-app-cli.md)):

| Template | Modules on top of the core | Entry |
|---|---|---|
| `standard` | — | a `main` process printing a greeting |
| `web` | `webserver`, `webserver-express` | a controller, `run web` |
| `rest` | the above + `rest-api` | a contract and the controller implementing it |

Each has `src/` with one example and its unit test, `config/` (whose files
reference the [JSON Schema](/.agents/context/modules/configuration.md#json-schemas-for-editors)
their module ships, as the modules' default files do), an
`alliage-modules.json` listing its modules and the `alliage-modules.d.ts`
generated from it ([why it is committed](/.agents/context/modules/module-installer.md#the-generated-types)),
an integration test using the
sandbox, `tsconfig.json`, Vitest configs, a `README.md` and a `yarn.lock`.
`dists/.common/` is copied over every template: today it is
`.scripts/install.js`, the `postinstall` hook of the templates.

All three register `@alliage/logger`, which the core modules need to start.
Their `config/logger.yaml` is the module's default file (JSON on stderr from
`info`), and their development scripts (`alliage:install`, `alliage:build`,
`alliage:run:dev`) set `LOG_FORMAT=pretty`: lines for a person while
developing, JSON for `alliage:run`.

## Everything here ships to users

A file added under `dists/<name>` or `dists/.common` lands in every new
project, **as soon as it is on the `beta` branch** — the CLI clones the branch;
there is no release step for templates. So:

- nothing specific to this repository (no workspace protocol, no reference to
  `packages/`, no agent docs);
- links in the READMEs point to the repository on GitHub, not to relative
  paths;
- a broken template on `beta` is a broken `create-alliage-app` for everyone.

## Why they are not workspace packages

- They depend on the **published** versions (`"@alliage/di": "^0.1.0-beta.8"`):
  that is what a user gets. As workspace members they would need
  `workspace:^`, which means nothing outside this repository.
- All three are named `app`, which a workspace does not allow.
- They carry their own `yarn.lock` so that a new project installs versions
  that were tested together.

The cost: a template can be out of date with the packages in this repository
until someone bumps its versions, and its lockfile goes stale after each
release.

## postinstall

`.scripts/install.js` makes `yarn add <alliage module>` also run
`alliage-scripts install <module>`. It reads `npm_config_argv`, which only
Yarn 1 sets; with other package managers it does nothing, and the module has
to be installed with `alliage:install`.

`alliage-scripts install` without a module name installs everything the
project depends on, with any package manager, and would replace this script
(`"postinstall": "yarn alliage:install"`). The templates cannot use it before
the `@alliage/module-installer` they pin is a version that has it: on an
older one the command fails for lack of its argument, and a template on
`beta` reaches users at once. Same for `--remove` and `--check`.

## Testing them

`pnpm test:dists [name]` (after `pnpm build`) is the only thing that runs a
template against the **local** packages
([how](/.agents/context/project/testing.md#template-tests)). It installs with
npm and ignores the `yarn.lock`, so it validates the templates' sources and
dependency ranges, not the lockfile.

The templates' integration tests must stay machine-independent: the `web` one
used to assert the client address was exactly `::1`
([why not](/.agents/context/sandbox/webserver-sandbox.md#the-client)).

Changing them: [update-templates](/.agents/skills/update-templates/SKILL.md).

## Related

- [distribution/create-app-cli.md](/.agents/context/distribution/create-app-cli.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
- [project/testing.md](/.agents/context/project/testing.md)
