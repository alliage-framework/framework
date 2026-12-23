---
name: project-agent-docs
description: 'How these docs are organised and written: leaves vs skills, front matter, links, docs:check.'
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
- `pnpm docs:check` verifies front matter, that every relative link and
  anchor resolves, and that every leaf and skill is listed in the index. The
  pre-commit hook and the CI run it, so broken docs cannot land. It cannot tell
  whether a claim is still *true* — that part is on whoever made the change.

Procedure: [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Related

- [Context index](/.agents/context/README.md)
- [project/conventions.md](/.agents/context/project/conventions.md)
