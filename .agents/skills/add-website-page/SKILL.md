---
name: add-website-page
description: Add or change a page of the documentation website — Markdown file, sidebar entry, links, local preview and build.
when-to-use:
  - Adding a concept page, a tutorial step or any other documentation page
  - Updating a concept page or a tutorial after a module's public API or a template changed
when-not-to-use:
  - Reference documentation of a module — that is the package's README.md
  - Agent documentation — see sync-agent-docs
---

# Add a website page

Read first: [website](/.agents/context/website/overview.md).

## Steps

1. **Place it.** `website/docs/<section>/<slug>.md`. Existing sections:
   `getting-started`, `concepts` (one idea per page), `tutorial` (CLI
   application), `tutorial-rest-api`, `tutorial-module`. Explaining an idea is
   a concept page; making the reader build something is a tutorial step;
   listing options is the package README. Read the neighbours first: a page
   only relies on what comes before it in the
   [learning path](/.agents/context/website/overview.md#the-learning-path),
   and reuses the running example rather than introducing a new one.
2. **Shape.** A concept page follows the shape of the others (the question it
   answers, the idea and why, how it looks, `What to remember`, `Practise it`,
   a lead to the next page). A tutorial step starts with a
   `The concept behind this step` note linking to its concept page.
   Front matter as the neighbours do (`sidebar_position`, `title`).
3. **Sidebar.** Add the page id to `website/sidebars.ts` at the right
   position: the sidebar is the reading order, and the previous/next links
   follow it. A page absent from the sidebar exists but is in no menu. A new
   concept also gets its line in the recap table and the glossary of
   `concepts/big-picture.md`.
4. **Code samples** must match the current packages and templates: commands
   (`npx @alliage/create-app-cli@beta …`, `alliage-scripts …`), file names
   under `config/`, class and event names. Copy from the templates in `dists/`
   or from an integration scenario rather than from memory.
5. **Links.** Internal links are relative to the docs (`./setup.md`,
   `../tutorial/overview.md`); a broken one fails the build, and so does a
   broken anchor (`./events.md#listening-to-an-event`).
   Links to source
   point to `https://github.com/alliage-framework/framework/tree/beta/…`;
   `pnpm docs:check` fails when what they point to does not exist.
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
