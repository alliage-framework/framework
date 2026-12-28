---
name: project-engineering-principles
description: 'How to approach every change: the ponytail ladder (least code that works) and the Karpathy guidelines (think first, simplicity, surgical changes, verified goals), and how they combine with the conventions.'
---

# Engineering principles

Two sets of principles apply to every task here. They come from two Claude
Code skills — `/ponytail:ponytail` and
`/andrej-karpathy-skills:karpathy-guidelines` — and are restated so that
any agent follows them, whether or not those plugins are installed. When a
skill is available, load it; this leaf is the binding summary either way.

## Think before coding (Karpathy 1)

- Read the task and the code it touches first; trace the real flow end to
  end. Laziness never shortens the reading.
- State assumptions. When two readings of the request lead to different
  results, say so and ask; when one is clearly the default, take it, say so
  in one line, and keep going.
- If a simpler approach exists, say so. Push back when warranted.
- Bug fix = root cause. Grep every caller of the function you are about to
  touch; one guard in the shared function beats one per caller.

## The least code that works (ponytail ladder)

Stop at the first rung that holds:

1. Does this need to exist at all? Speculative need → skip it, say so.
2. Is it already in this codebase? Reuse the helper, type or pattern a few
   files over — another module almost always shows the shape
   ([module anatomy](/.agents/context/modules/module-anatomy.md)).
3. Does the standard library do it?
4. Does the platform do it natively (Node.js, TypeScript, pnpm, Nx)?
5. Does an installed dependency do it? Never add a dependency for a few lines.
   Every runtime dependency of a published package is installed by every
   application using it.
6. Can it be one line?
7. Only then: the minimum code that works.

And, from both sets (Karpathy 2):

- No features beyond what was asked, no abstraction for a single use, no
  configuration for a value that never changes, no error handling for
  impossible states, no scaffolding "for later".
- If 200 lines could be 50, rewrite it. Boring beats clever.
- A deliberate shortcut with a known ceiling carries a `ponytail:` comment
  naming the ceiling and the upgrade path.

Never simplified away: validation of what an application provides (module
manifests, configuration files, build task parameters, HTTP requests), error
handling that prevents data loss, security measures, anything the user
explicitly asked for.

The framework's own philosophy points the same way: it "does nothing by
default", and a feature belongs in a module only when it cannot be a module of
its own ([packages](/.agents/context/architecture/packages.md)).

## Surgical changes (Karpathy 3)

- Every changed line traces to the request. Match the surrounding style —
  it differs between packages ([conventions](/.agents/context/project/conventions.md#formatting)).
- Don't improve, reformat or refactor adjacent code that is not broken.
- Remove what *your* change orphaned (imports, helpers, variables). Mention
  other dead code you notice; don't delete it unasked.

**Where the conventions override this:** a change of a module's public surface
(event, configuration key, exported class) is not finished until the packages
built on it, the templates and the tutorials follow
([conventions](/.agents/context/project/conventions.md#public-api)). Doc
updates are never "adjacent": they are part of the change
([AGENTS.md](/AGENTS.md#documentation-is-part-of-every-change)).

## Goal-driven execution (Karpathy 4)

- Turn the task into a check before writing code: "fix the bug" → a test that
  reproduces it, then passes; "refactor" → tests green before and after.
- For multi-step work, state the plan as steps with the check for each.
- Loop until the check passes, and report which checks ran — and which
  could not.
- Non-trivial logic leaves one runnable check behind: a unit test next to the
  code, or a scenario in an integration suite when the behaviour only shows in
  a running application ([testing](/.agents/context/project/testing.md)).
- **The check of a change of behaviour includes an end-to-end one**: an
  integration scenario that fails without the change, added with it or
  already there — and then named, not assumed
  ([why](/.agents/context/project/testing.md#every-change-is-covered-end-to-end)).

## Saying less

Code first, then at most a few lines: what was skipped and when it would be
worth adding. An explanation longer than the code is complexity smuggled back
in as prose. Explanations the user asked for are the exception.

## Related

- [project/conventions.md](/.agents/context/project/conventions.md)
- [project/testing.md](/.agents/context/project/testing.md)
- [architecture/packages.md](/.agents/context/architecture/packages.md)
