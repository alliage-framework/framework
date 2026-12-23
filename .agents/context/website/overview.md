---
name: website-overview
description: 'The Docusaurus website: where pages and the sidebar live, what the tutorials cover, the build constraints (broken links, Docusaurus version), and how it is deployed to alliage-framework.github.io.'
---

# Website

`website/` — a Docusaurus 3 site published at
`https://alliage-framework.github.io`. It is a workspace package
(`alliage-documentation`) but not part of `pnpm build`.

## Content

```text
website/
  docs/
    intro.md
    tutorial/              # build a CLI application, 12 pages
    tutorial-rest-api/     # build a REST API
    tutorial-module/       # write and distribute a module
  sidebars.ts              # the order of the pages — a page absent from it is not in the menu
  src/pages/index.tsx      # home page; src/components/HomepageFeatures
  src/css/custom.css       # theme
  static/img/              # logos, illustrations
  docusaurus.config.ts
```

The tutorials are the **narrative** documentation; the reference for each
module is its package `README.md`, which the website does not import. A change
of a module's public API therefore has up to three places to update: the
README, the tutorials that use it, and the templates.

`TUTORIAL.md` and `TUTORIAL_REST_API.md` at the root of `website/` are
standalone Markdown files outside `docs/`. They are not part of the site.

## Building

```bash
pnpm website:start   # port 3000
pnpm website:build
```

- `onBrokenLinks: 'throw'`: an internal link to a page that does not exist
  fails the build, and so the CI. Broken Markdown links only warn.
- "Edit this page" links point to `website/` on the `beta` branch of this
  repository (`editUrl` in `docusaurus.config.ts`).
- **Docusaurus is pinned to an exact version** (3.10.2), with
  `@docusaurus/faster` installed because the config enables the `future.v4`
  flag, which requires it from 3.10 on. Versions 3.8 and 3.9 fail to build
  with the webpack that a fresh install resolves. Upgrade all the
  `@docusaurus/*` packages together, and build before committing.
- The site is neither linted nor formatted by the repository's tooling
  (`website/**` is ignored by ESLint).

## Deployment

`https://alliage-framework.github.io` is an organization site: GitHub serves
it from the repository named `alliage-framework.github.io`, so the built files
have to be pushed there. The **Website** workflow
(`.github/workflows/website.yml`) builds the site and pushes `website/build`
to that repository's `gh-pages` branch with a deploy key
(`WEBSITE_DEPLOY_KEY`). Without the secret it builds, skips the deployment and
prints a warning.

It is **started by hand, from `beta` only** — like releases, publishing is a
decision, not a side effect of merging. A merged change of `website/` is
therefore not online until someone runs the workflow; say so when handing such
a change back.

The CI builds the website on every push in a separate job, so a broken link is
caught before `beta`.

Adding a page: [add-website-page](/.agents/skills/add-website-page/SKILL.md).

## Related

- [project/ci.md](/.agents/context/project/ci.md)
- [distribution/templates.md](/.agents/context/distribution/templates.md)
- [project/monorepo-origin.md](/.agents/context/project/monorepo-origin.md)
