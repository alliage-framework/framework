---
name: website-overview
description: 'The Docusaurus website: the learning path (start, concepts, tutorials) and the rules its pages follow, where pages and the sidebar live, the build constraints (broken links, Docusaurus version), and how it is deployed to alliage-framework.github.io.'
---

# Website

`website/` — a Docusaurus 3 site published at
`https://alliage-framework.github.io`. It is a workspace package
(`alliage-documentation`) but not part of `pnpm build`.

## Content

```text
website/
  docs/
    intro.md                 # what Alliage is, how to read the documentation
    getting-started/         # create and run the `standard` template
    concepts/                # one idea per page, philosophy → big picture
    tutorial/                # practice: build a CLI application
    tutorial-rest-api/       # practice: build a REST API
    tutorial-module/         # write and distribute a module
  sidebars.ts              # the order of the pages — a page absent from it is not in the menu
  src/pages/index.tsx      # home page; src/components/HomepageFeatures
  src/css/custom.css       # theme
  static/img/              # logos, illustrations
  docusaurus.config.ts
```

The website is the **narrative** documentation; the reference for each
module is its package `README.md`, which the website does not import. A change
of a module's public API therefore has up to four places to update: the
README, the concept page that explains it, the tutorials that use it, and the
templates.

## The learning path

The site is meant to be read from top to bottom by someone who knows nothing
of Alliage, and to leave them able to explain how an application works. The
single sidebar *is* that path, and the previous/next links follow it:

1. **Start here** — `intro`, then `getting-started/first-application`: a
   running application before any theory. The concept pages point back to its
   files.
2. **Understand Alliage** — `concepts/`, in dependency order: philosophy,
   modules, lifecycle, services, configuration, events, processes,
   environments and build, testing, web, big picture (a trace of one command,
   a recap table, questions, the glossary).
3. **Practice** — the two application tutorials, then the module tutorial.

The rules that keep it pedagogical:

- **A page only relies on what comes before it** in the sidebar. A term used
  earlier than its page is either explained in one sentence or linked forward
  as "explained in …". Inserting or moving a page means re-reading its
  neighbours.
- **A concept page has one shape:** the question it answers (a blockquote
  under the title), the idea and *why* it is that way, how it looks in the
  starter application, `What to remember`, a `Practise it` link to the
  tutorial steps, and one sentence leading to the next page.
- **Concepts explain, tutorials make the reader do, READMEs list.** A concept
  page does not enumerate every option or event; it links to the README.
  A tutorial step starts with a `The concept behind this step` note linking to
  its concept page rather than re-explaining it.
- **A new concept gets a line in the recap table and the glossary** of
  `concepts/big-picture.md`, and in the table of `intro.md` when it changes
  what a reader would look for.
- **Say what things cost.** The philosophy page states the trade-offs of the
  design; keep that tone rather than selling.
- Diagrams are text in code blocks: no diagram plugin is installed, to keep
  the pinned Docusaurus set small.

The example that runs through the concept pages is the `standard` template
and the greeting application of the CLI tutorial (`MainProcess`,
`MessageFactory`): reuse it instead of introducing another one.

`TUTORIAL.md` and `TUTORIAL_REST_API.md` at the root of `website/` are
standalone Markdown files outside `docs/`. They are not part of the site.

## Building

```bash
pnpm website:start   # port 3000
pnpm website:build
```

- `onBrokenLinks: 'throw'`: an internal link to a page that does not exist
  fails the build, and so the CI. Broken Markdown links and anchors only warn:
  read the output of the build after renaming a heading, the concept pages
  link to each other's sections.
- `.md` files are parsed as MDX: `{…}` and `<name>` outside code are
  expressions and tags. Keep them in backticks.
- An admonition title goes in brackets, `:::info[Title]`. The older
  `:::info Title` is an MDX 1 compatibility that the `future.v4` flag turns
  off: it builds without a warning and is printed as plain text.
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
