---
name: website-overview
description: 'The Docusaurus website: the learning path (start, concepts, tutorials) and the rules its pages follow, where pages and the sidebar live, the theme (design tokens, fonts, home page), the build constraints (broken links, Docusaurus version), and how it is deployed to alliage-framework.github.io.'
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
  src/css/custom.css       # theme: design tokens, then every component
  static/img/              # logos
  docusaurus.config.ts     # navbar, footer, fonts, colours of the code blocks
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
   environments and build, testing, web, guards limits and caches (the four
   modules acting on a request before its action, which no template
   installs), queues (jobs, processors, the worker and the broker adapters),
   logging, big picture (a trace of one command,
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

## Theme

The look is the classic Docusaurus theme restyled with CSS: **no component is
swizzled** and no dependency was added for it. Swizzle only when CSS cannot do
it, and write it here when you do.

- **Tokens first.** `src/css/custom.css` starts with the design tokens
  (`--al-*`): steel greys, copper, radii, the colours of each admonition type,
  with the light values in `:root` and the dark ones in `[data-theme='dark']`.
  The Infima variables (`--ifm-*`) are then mapped onto them, and every
  component rule below uses a token. Change a colour in the tokens, never in a
  rule; a new colour needs both a light and a dark value.
- **Copper has two tokens.** `--al-copper` (`#b8895c`, the brand colour) only
  reaches 3:1 on white: it is for borders, dots and markers. Text and links
  use `--al-copper-text`, which passes 4.5:1 in both modes.
- **Fonts** are loaded from Google Fonts by `stylesheets` in
  `docusaurus.config.ts`: Inter (text), Space Grotesk (headings) and JetBrains
  Mono (code). The monospace font was chosen because its box-drawing
  characters keep the text diagrams aligned: check a diagram page
  (`concepts/lifecycle`) before replacing it.
- **Code blocks** get their colours from the two `prismTheme(...)` palettes of
  `docusaurus.config.ts`, because Prism writes them inline. Their
  `background` must equal `--al-code-bg`. A code block never wraps: a diagram
  of about 55 characters fits the content column on a desktop and scrolls on a
  phone, and tables do the same.
- **The sidebar is styled from its structure.** A category that cannot be
  collapsed and has no page of its own (`Start here`, `Understand Alliage`) is
  shown as a section label; a category that opens is shown as an item. Nothing
  in `sidebars.ts` says which is which, so changing `collapsible` or `link`
  there changes the look.
- **The home page** (`src/pages/index.tsx`, `src/components/HomepageFeatures`)
  has its own CSS modules, which only read the tokens. Its code window and its
  closing band stay dark in both modes (`--al-ink-*`), so the window is
  coloured by hand rather than by Prism. It shows `src/processes/main.ts` of
  the `standard` template and the commands of
  `getting-started/first-application.md`: when the template or that page
  changes, change the window too. The home page keeps the three stages of the
  learning path (start, understand, practice).
- **The navbar** has two items written for the theme: the `beta` pill (an
  `html` item) and the GitHub link, an icon in the navbar and a labelled link
  in the mobile menu (`.navbar-github`).
- Check a change of the theme in light and dark mode, and at a phone width.
  The colour mode follows the system (`respectPrefersColorScheme`), then the
  reader's choice.

## Building

```bash
pnpm website:start   # port 3000
pnpm website:build
```

- **A broken internal link fails the build**, and so the CI, whatever it
  points to: a page (`onBrokenLinks`), a Markdown file
  (`onBrokenMarkdownLinks`) or a heading (`onBrokenAnchors`), all three set to
  `throw`. The last two only warned, and a warning in the output of a build
  is not read: the concept pages link to each other's sections, and renaming
  a heading broke them silently.
- **The links to GitHub are checked by `pnpm docs:check`**, which Docusaurus
  cannot do: a link to a package or a file of this repository must exist, and
  none may point to a former repository
  ([what it verifies](/.agents/context/project/agent-docs.md#keeping-it-true)).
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
