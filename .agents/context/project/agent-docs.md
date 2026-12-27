---
name: project-agent-docs
description: 'How these docs are organised and written: leaves vs skills, front matter, links, and what docs:check verifies in them, in the READMEs and in the website pages.'
---

# Agent docs

Two kinds of file, and they do not overlap:

| | Where | Holds |
|---|---|---|
| **Context leaf** | `.agents/context/<area>/<topic>.md` | what is true and *why* — design, invariants, traps |
| **Skill** | `.agents/skills/<name>/SKILL.md` | a procedure — steps, commands, a checklist — that links to leaves for the why |

`AGENTS.md` is the entry point and stays short. `.agents/context/README.md` is
the index: one line per leaf. `CLAUDE.md` only imports `AGENTS.md`, and
`.claude/skills` is a symlink to `.agents/skills`, so Claude Code discovers the
same skills other agents read.

The package READMEs (`packages/*/README.md`) and the website are the **user**
documentation: how to use a module from an application. Agent docs are about
working *on* this repository and do not repeat them — a leaf links to the
README for the public API and keeps the design, the invariants and the traps.

## Links in the READMEs

- A package README links to another package with a **relative path**
  (`../di#service-container-api`): it follows the reader's branch, and it is
  what `docs:check` can resolve.
- The READMEs of `dists/` link to this repository with **absolute URLs**
  (`https://github.com/alliage-framework/framework/tree/beta/packages/…`):
  a template is copied into an application, where a relative path leads
  nowhere. Inside a template, a relative link points to a file of the
  template.
- **Never link to a former repository** (`core`, `web`, `sandbox`, `dists`…):
  they were merged here and no longer change
  ([origin](/.agents/context/project/monorepo-origin.md)).

## Context leaves

Front matter, required:

```yaml
---
name: modules-lifecycle-events   # <area>-<file>, kebab-case
description: 'What the leaf covers, specific enough to decide whether to open it.'
---
```

- **One topic per leaf.** Aim for under ~120 lines; split when a leaf grows
  two topics an agent would open for different tasks.
- **State the why.** A rule without its reason is the one somebody "fixes".
  The reasoning is what makes these docs worth reading.
- **Link, don't copy.** A fact lives in one leaf; others link to it with a
  repo-rooted path (`/.agents/context/area/topic.md#anchor`).
- End with `## Related` — the two to four leaves a reader most likely needs
  next.
- Only write what the code, the CI or a README shows. A guess presented as a
  fact is worse than a missing leaf.

## Skills

```yaml
---
name: add-module               # matches the folder name
description: One line: what the skill does. No trigger phrasing.
when-to-use:
  - A trigger scenario
when-not-to-use:               # optional
  - A scenario that belongs to another skill
---
```

Triggers live in front matter only — no "When to use" section in the body.
The body is steps and checks; architecture is a link to a leaf. Long
sub-procedures go in `references/<topic>.md` beside `SKILL.md`.

## Keeping it true

- **Every change ships its doc change** — the rule and its five-step
  checklist live in [AGENTS.md](/AGENTS.md#documentation-is-part-of-every-change),
  which every agent loads. A task is not finished until the leaves, skills and
  index it affects are true again.
- A principle stated in review is written into the matching leaf, with its
  reason, before the PR merges.
- `pnpm docs:check` (`scripts/check-docs.mjs`) verifies front matter and that
  every leaf and skill is listed in the index; then, in the agent docs **and
  in the READMEs** (the repository's and its directories', each package's,
  each template's), that
  every link and anchor resolves. A link counts when it is relative or when it
  is a `tree` / `blob` URL of this repository — the path must exist here — and
  an anchor on a directory is looked up in its `README.md`, as GitHub shows
  it (`#readme` being that README itself). A link to a former repository of the organization is refused. Other
  URLs are not fetched: the check stays offline and instant. The pre-commit
  hook and the CI run it, so broken docs cannot land. It cannot tell whether a
  claim is still *true* — that part is on whoever made the change.
- In the **pages of the website** (`website/docs`), it only checks the links
  to GitHub, with the same two rules: a URL of this repository must lead to
  something that exists, and no former repository. The links between the
  pages are Docusaurus's to resolve — routes, Markdown files, heading ids are
  its own — and `pnpm website:build` fails on a broken one, anchors included
  ([website](/.agents/context/website/overview.md#building)). Two
  checkers for the same links would only disagree.

Procedure: [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Related

- [Context index](/.agents/context/README.md)
- [project/conventions.md](/.agents/context/project/conventions.md)
