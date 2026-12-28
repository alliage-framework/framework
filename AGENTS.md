# AGENTS.md

## Project

**Alliage** is a minimalist, modular and unopinionated Node.js framework. The
framework itself does almost nothing: it loads **modules** and dispatches
lifecycle events to them (`init`, then `install`, `build` or `run`). Every
feature — dependency injection, configuration, processes, a web server, a REST
layer, a job queue — is a module an application chooses to install.

This repository is the monorepo of everything Alliage: the framework, its
official modules, two test helpers, the application templates, the
`create-alliage-app` CLI and the documentation website.

TypeScript (ESM, `NodeNext`), pnpm workspace + Nx, Vitest, ESLint, Docusaurus
for the website. Packages are published to npm under `@alliage/*`, currently
as betas from the `beta` branch.

## Engineering principles

Every task follows the **ponytail** and **Karpathy** principles. In Claude
Code, load `/ponytail:ponytail` and `/andrej-karpathy-skills:karpathy-guidelines`
when they are installed; every agent follows the summary below either way.
Full version, and how it combines with the conventions:
[project/engineering-principles.md](.agents/context/project/engineering-principles.md).

- **Think before coding.** Read the code the change touches and trace the
  flow first. State assumptions; ask when readings diverge, otherwise take
  the default and say so. Fix root causes, where every caller routes through.
- **Least code that works.** Climb the ladder and stop at the first rung that
  holds: not needed at all → already in this repo → stdlib → native platform
  → installed dependency → one line → minimum new code.
- **Simplicity first.** Nothing speculative: no unasked features, single-use
  abstractions, unneeded config or impossible-case handling. Never simplify
  away the validation of what an application provides, data-loss protection
  or security.
- **Surgical changes.** Every changed line traces to the request; match the
  local style; clean up only what your change orphaned and mention the rest.
  Docs are always in scope.
- **Goal-driven.** Turn the task into a check (a failing test, a build, an
  integration scenario), loop until it passes, and report what ran.
- **Covered end to end.** Every change of behaviour is exercised by a test
  that runs a real application — a case added with it, or a scenario that
  already goes through it, which you name. Unit tests at 100% do not replace
  it ([why and how](.agents/context/project/testing.md#every-change-is-covered-end-to-end)).

## Documentation is part of every change

**A change is not done until the docs describe it.** This applies to every
change — code, config, scripts, tests, dependencies, workflows — however
small, and it is not optional when the task did not mention docs.

Before you consider any task finished:

1. **Find what the change makes untrue or incomplete:** the owning leaf in
   `.agents/context/`, any skill whose steps it changes, this file, and — when
   a package's public behaviour moved — its `README.md`, the templates in
   `dists/` and the concept pages and tutorials in `website/docs/`.
   `grep -rln "<symbol, path or concept>" .agents AGENTS.md` finds the first three.
2. **Update them in the same change**, with the reason, not just the what.
   Delete claims the change made false. A new mechanism with no leaf gets a
   new leaf; a new repeatable procedure gets a skill.
3. **Keep the index true:** a leaf or skill added, moved, renamed or
   re-described is reflected in [`.agents/context/README.md`](.agents/context/README.md).
4. **Run `pnpm docs:check`.** It covers the agent docs, the links of the
   READMEs and those of the website to this repository, and also runs in the
   pre-commit hook and in CI.
5. **Say what you updated** in your final summary — or why no doc needed to
   change.

A principle stated in review is written into its leaf before the PR merges.
How: [sync-agent-docs](.agents/skills/sync-agent-docs/SKILL.md) and
[project/agent-docs.md](.agents/context/project/agent-docs.md).

## Agent context

Do not read everything. Open the index, pick the leaf the task needs, follow
its `Related` links:

- **Index of every leaf and skill:** [`.agents/context/README.md`](.agents/context/README.md)
- **Skills** (procedures) live in [`.agents/skills/`](.agents/skills/); `.claude/skills` links there.
- **How these docs are written and kept true:** [project/agent-docs.md](.agents/context/project/agent-docs.md)

| Task | Start with |
|---|---|
| New module package | [add-module](.agents/skills/add-module/SKILL.md) |
| New event in a module | [add-module-event](.agents/skills/add-module-event/SKILL.md) |
| New or changed configuration option | [add-config-option](.agents/skills/add-config-option/SKILL.md) |
| End-to-end test of a real application | [add-integration-test](.agents/skills/add-integration-test/SKILL.md) |
| Changing the application templates | [update-templates](.agents/skills/update-templates/SKILL.md) |
| Publishing packages | [release-packages](.agents/skills/release-packages/SKILL.md) |
| New or changed website page | [add-website-page](.agents/skills/add-website-page/SKILL.md) |
| New webserver adapter | [add-webserver-adapter](.agents/skills/add-webserver-adapter/SKILL.md) |
| New queue adapter (a message broker) | [add-queue-adapter](.agents/skills/add-queue-adapter/SKILL.md) |
| What happens to an HTTP request? | [web/request-pipeline.md](.agents/context/web/request-pipeline.md) |
| Where does this code go? | [architecture/packages.md](.agents/context/architecture/packages.md) |
| How does a module work? | [modules/module-anatomy.md](.agents/context/modules/module-anatomy.md) |
| What runs when, at startup? | [modules/lifecycle-events.md](.agents/context/modules/lifecycle-events.md) |
| Logging from a module, and what to log | [modules/logging.md](.agents/context/modules/logging.md) |

## Rules that are easy to break

Full list with reasons: [project/conventions.md](.agents/context/project/conventions.md).

- **Packages import each other through their built `dist`.** Rebuild a
  package before testing what depends on it
  ([why](.agents/context/project/commands.md#the-stale-dist-trap)).
- **Dependencies point down only:** `framework` ← `di` ← `lifecycle` ←
  `config-loader`, `module-installer` ← `logger` ← the other core modules ←
  `webserver` ← `webserver-express` / `rest-api` / `guard` / `throttler` / `response-cache` (which also builds on `cache`).
  `queue` is a core module; its adapters (`queue-bullmq`, `queue-rabbitmq`, `queue-nats`) build on it.
- **Alliage modules are `peerDependencies`**, mirrored in `devDependencies`,
  always as `workspace:^`. pnpm is strict: declare what you import.
- **`alliageManifest.dependencies` is kept in sync by hand** with the peer
  dependencies; the only check is a warning of the module installer, when a
  module is installed.
- **Event, service, config, process, task and log scope names are public API.** Never
  rename one; a change to a module's surface also updates its README, the
  templates and the website (concept pages and tutorials).
- **ESM: relative imports end in `.js`.** `create-app-cli` (CommonJS) is the
  only exception.
- **Standard decorators only** — never enable `experimentalDecorators` in this
  repository.
- **Extend through events**, not options or subclasses: modules talk to each
  other on the event manager, never by calling each other's internals.
- **Register services before the container freezes** (`registerServices()`,
  at the latest on `INIT`); fetch them from `POST_INIT` on.
- **`dists/` ships to users from `beta` as is**, outside the workspace, on
  published versions.
- **Unit coverage stays at 100%**; `pnpm test:unit` fails below it.
- **Every change is covered by an end-to-end test**, directly or indirectly:
  no event, option, process or error ships with unit tests alone
  ([testing](.agents/context/project/testing.md#every-change-is-covered-end-to-end)).
- **Releases only through the Release workflow.** No manual `version`,
  `CHANGELOG.md`, tag or `npm publish`.

## Working here

- Commands: [project/commands.md](.agents/context/project/commands.md). Before
  handing work back: `pnpm lint`, the unit tests of what you touched (after
  `pnpm build`), the integration suites that cover the change (all of them,
  `pnpm test:integration`, when it crosses modules), `pnpm test:dists` when a
  template or what it uses changed. Say which test covers the change.
- **Docs move with the code** — see [above](#documentation-is-part-of-every-change).
- Integration tests run through pnpm or Nx, never a bare `vitest`
  ([testing](.agents/context/project/testing.md#integration-tests)).
- Start the website dev server with the preview tool (`.claude/launch.json`),
  not Bash.
- Where the repository's oddities come from (renamed packages, mixed styles,
  tag names): [project/monorepo-origin.md](.agents/context/project/monorepo-origin.md).
