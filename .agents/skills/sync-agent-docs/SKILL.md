---
name: sync-agent-docs
description: Bring the agent docs in line with a change — update the owning leaf, add or split leaves, refresh the context index and AGENTS.md pointers, run docs:check.
when-to-use:
  - Before finishing any change — the AGENTS.md documentation rule applies to every task
  - Any code change whose behaviour a context leaf describes
  - A leaf or skill was added, moved, renamed or deleted
  - A reviewer stated a principle that is not written down yet
when-not-to-use:
  - Editing a package README or a website page alone — those are user documentation, not agent leaves (but check the leaves that describe the same behaviour)
---

# Sync the agent docs

Read first: [agent docs](/.agents/context/project/agent-docs.md).

## Steps

1. **Find the owning leaf.** Search the index and the leaves for the code
   path or concept you changed:

   ```bash
   grep -rln "<symbol or path>" .agents AGENTS.md
   ```

2. **Update the claim** in that leaf — the behaviour *and* the reason. Remove
   statements the change made false; do not leave history ("used to…")
   unless the old shape still matters to a reader.
3. **New topic?** Create `.agents/context/<area>/<topic>.md` with `name` /
   `description` front matter and a `## Related` footer. Split a leaf that
   now serves two different tasks.
4. **New procedure?** Create `.agents/skills/<name>/SKILL.md` with `name`,
   `description`, `when-to-use` front matter.
5. **Index.** Add, move or reword the line in `.agents/context/README.md`
   (leaf tables and the skills table). Copy the leaf's `description`.
6. **AGENTS.md** only changes when a top-level rule or the doc map itself
   changes. Keep it short.
7. **User documentation.** If the public behaviour of a package moved, its
   `README.md` changes too, and the website concept pages, tutorials and
   templates that use it ([public API](/.agents/context/project/conventions.md#public-api)).
8. **Check:**

   ```bash
   pnpm docs:check
   ```

   It fails on missing front matter, a leaf or skill absent from the index,
   and — in the agent docs, the READMEs and the links of the website to
   GitHub — a broken link or anchor or a link to a former repository
   ([what it verifies](/.agents/context/project/agent-docs.md#keeping-it-true)).
   The pre-commit hook and the CI run it too.
9. **Report** in your final summary which docs you changed, or why none
   needed to.
