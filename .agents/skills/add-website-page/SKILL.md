---
name: add-website-page
description: Add or change a page of the documentation website — Markdown file, sidebar entry, links, local preview and build.
when-to-use:
  - Adding a tutorial step or a new documentation page
  - Updating a tutorial after a module's public API or a template changed
when-not-to-use:
  - Reference documentation of a module — that is the package's README.md
  - Agent documentation — see sync-agent-docs
---

# Add a website page

Read first: [website](/.agents/context/website/overview.md).

## Steps

1. **Place it.** `website/docs/<section>/<slug>.md`. Existing sections:
   `tutorial` (CLI application), `tutorial-rest-api`, `tutorial-module`. A
   tutorial step continues from the previous one: read its neighbours first,
   and reuse their example application rather than introducing a new one.
2. **Front matter** as the neighbours do (`sidebar_position`, `title` when the
   heading is not enough).
3. **Sidebar.** Add the page id to `website/sidebars.ts` at the right
   position. A page absent from the sidebar exists but is in no menu.
4. **Code samples** must match the current packages and templates: commands
   (`npx @alliage/create-app-cli@beta …`, `alliage-scripts …`), file names
   under `config/`, class and event names. Copy from the templates in `dists/`
   or from an integration scenario rather than from memory.
5. **Links.** Internal links are relative to the docs (`./setup.md`,
   `../tutorial/overview.md`); a broken one fails the build. Links to source
   point to `https://github.com/alliage-framework/framework/tree/beta/…`.
6. **Preview.** `pnpm website:start` (in Claude Code, the `website` entry of
   `.claude/launch.json`) and read the page in the browser, including its
   position in the sidebar and the previous/next links.
7. **Build.** `pnpm website:build` must succeed.
8. **Publication is separate.** Merging does not deploy: the site is updated
   when someone runs the **Website** workflow from `beta`
   ([deployment](/.agents/context/website/overview.md#deployment)). Mention it
   in your summary.
9. **Docs.** Update the [website](/.agents/context/website/overview.md) leaf
   when a section is added or the structure changes, then
   [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm website:build
pnpm docs:check
```
