---
name: agent-context-index
description: 'Index of the agent context docs under .agents/context and the repo skills under .agents/skills. Start here after AGENTS.md.'
---

# Agent context

Small, single-topic docs for agents working in this repo. Open the one leaf the task needs; each ends with links to the next most useful ones.

Conventions for writing and maintaining these files: [project/agent-docs.md](/.agents/context/project/agent-docs.md). After adding, moving or renaming a leaf or skill, update this index and run `pnpm docs:check`.

## Project and process

How to run, test, release and document work here; the conventions; where the repository comes from.

| Doc | Summary |
|---|---|
| [project/agent-docs.md](/.agents/context/project/agent-docs.md) | How these docs are organised and written: leaves vs skills, front matter, links, and what docs:check verifies in them, in the READMEs and in the website pages. |
| [project/ci.md](/.agents/context/project/ci.md) | The GitHub workflows (CI, Release, Website), what triggers them, and the secrets and settings they rely on. |
| [project/commands.md](/.agents/context/project/commands.md) | Install, build, lint, unit/integration/template tests, website, docs check; how to target one package. |
| [project/conventions.md](/.agents/context/project/conventions.md) | The house rules visible in the code: ESM and .js imports, decorators, public API stability, peer dependencies, formatting per package, lint scope, commits. |
| [project/engineering-principles.md](/.agents/context/project/engineering-principles.md) | How to approach every change: the ponytail ladder (least code that works) and the Karpathy guidelines (think first, simplicity, surgical changes, verified goals), and how they combine with the conventions. |
| [project/monorepo-origin.md](/.agents/context/project/monorepo-origin.md) | Where each directory came from, what was renamed on import, how the history and tags were carried over, and what still lives in the old repositories. |
| [project/releasing.md](/.agents/context/project/releasing.md) | Release groups and their tags, the manual Release workflow, why bumps are explicit, how workspace ranges are published, and what never to do by hand. |
| [project/testing.md](/.agents/context/project/testing.md) | The three test tiers (unit, integration, templates), the rule that every change is covered end to end, what each tier needs built or on the PATH, and the traps of each. |

## Architecture

What lives where, which way dependencies point, how the workspace is wired, and what an application looks like.

| Doc | Summary |
|---|---|
| [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md) | What an Alliage application looks like on disk and how the modules find its files: alliage-modules.json, config/, src/ vs dist/, environments, the standard scripts. |
| [architecture/packages.md](/.agents/context/architecture/packages.md) | What each package and top-level directory owns, the dependency direction between them, and where new code goes. |
| [architecture/workspace.md](/.agents/context/architecture/workspace.md) | pnpm workspace rules: strict node_modules, workspace:^ ranges, peer vs dev dependencies, where shared tooling and configs live, Nx targets. |

## Framework

`@alliage/framework`: the kernel and the `alliage-scripts` command.

| Doc | Summary |
|---|---|
| [framework/kernel.md](/.agents/context/framework/kernel.md) | The Kernel: the four events, how modules are ordered and filtered by environment, what init receives, the primitive container and when it freezes. |
| [framework/scripts.md](/.agents/context/framework/scripts.md) | alliage-scripts: the three scripts, which modules are imported (those of the environment) and how (resolved from the project root), and the Arguments / CommandBuilder / ArgumentsParser helpers every module uses for its CLI. |

## Modules

The shape of a module package and the core modules: events, services, configuration, install, build, run.

| Doc | Summary |
|---|---|
| [modules/cache.md](/.agents/context/modules/cache.md) | The cache module: the Cache service and what it owns (default TTL, events, computations in progress), stores selected by name, the memory store and why it copies values, what undefined means, why nothing is logged about an entry. |
| [modules/builder.md](/.agents/context/modules/builder.md) | What alliage-scripts build does: config/builder.yaml tasks, the task contract, the built-in shell and config tasks, parameter validation and the {ENV} placeholder. |
| [modules/configuration.md](/.agents/context/modules/configuration.md) | How a module declares, validates and reads its YAML configuration; the JSON Schemas generated for editors; the load pipeline and its events; environment variable placeholders; the compiled version read outside of development; parameters.yaml. |
| [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md) | The ServiceContainer: registering services and parameters, the five dependency kinds, the check against constructors, service definitions and the generated registries that type names, lookup by class, lazy instantiation, freezing; branches, for the state that follows the execution. |
| [modules/error-handler.md](/.agents/context/modules/error-handler.md) | How uncaught errors are printed, why only the main script installs the handlers, and what the output format means for tests. |
| [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md) | The event manager and how events are typed from their class, the lifecycle events emitted around each kernel event and their order, when the service container freezes, how a module defines its own events, and what is left of the name-based API. |
| [modules/logging.md](/.agents/context/modules/logging.md) | The logger module: where it sits and why, loggers and scopes, what is kept until the configuration is applied, how records reach the transports, the engine that hides pino, the narration of the modules below it, and the rules for writing logs in a module. |
| [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md) | The shape every module package shares: the module class and its two base classes, file layout, the alliageManifest, base-files, and what makes up its public surface. |
| [modules/module-installer.md](/.agents/context/modules/module-installer.md) | What alliage-scripts install does: one module or the whole project, the check and the removal, the three phases, the version hash that makes it idempotent, installation procedures (copyFiles, mergeYaml, message) with their state and their revert, the questions before anything destructive, and how modules are resolved. |
| [modules/processes.md](/.agents/context/modules/processes.md) | What alliage-scripts run does: how a process is selected and configured, its return value and exit code, signals, shutdown of long-running processes. |
| [modules/queue.md](/.agents/context/modules/queue.md) | The queue module: queues declared in the configuration, jobs declared once and typed on both sides, processors whose methods are given jobs by @Process, the worker and what it decides (retries, outcomes), the adapter contract and its conformance cases, the three ways to reach the broker natively, the memory adapter, shutdown. |
| [modules/queue-adapters.md](/.agents/context/modules/queue-adapters.md) | The adapters of the queue module: what each maps the three outcomes of a delivery to, what it exposes natively, its configuration and traps, and what its tests need to run (a real broker). |
| [modules/service-loading.md](/.agents/context/modules/service-loading.md) | How an application's classes become services: config/services.yaml globs, the @Service decorator, the generated types of the service names, the compiled list of files read outside of development, and events listeners loaded by events-listener-loader. |
| [modules/typescript.md](/.agents/context/modules/typescript.md) | The TypeScript module: the typescript build task, how --use-typescript re-executes the command through tsx, --watch, ALLIAGE_TS_SERVICES_BASEPATH, why the base tsconfig targets ES2022 without legacy decorators, and what its installation sets up in the configuration of the other modules. |

## Web

The web server and its request pipeline, the Express adapter, the REST API module, the guards, the throttler and the response cache.

| Doc | Summary |
|---|---|
| [web/express-adapter.md](/.agents/context/web/express-adapter.md) | The Express adapter: how little of Express is used (router, request, response), the settings and the env setting, what its Request and Response override and why, native Express middlewares. |
| [web/guard.md](/.agents/context/web/guard.md) | The guard module: guards as services found by class, @Guard on route metadata, the order they are asked in, what a refusal is and who answers it, why it acts on PRE_CONTROLLER with a priority, the events that replace options. |
| [web/request-pipeline.md](/.agents/context/web/request-pipeline.md) | What every HTTP request goes through in the webserver module, whatever the adapter: the steps in order, what a finished response skips, how errors reach the error middlewares, what happens to an error nobody handles, the branch and the logs of each request. |
| [web/response-cache.md](/.agents/context/web/response-cache.md) | The response-cache module: @CacheResponse on route metadata, the lookup on PRE_CONTROLLER after the guards and the store on POST_REQUEST, what is kept of a response and what is not, the key, why a request with credentials bypasses the cache unless the action says otherwise, the events. |
| [web/rest-api.md](/.agents/context/web/rest-api.md) | The rest-api module: contracts declared with Zod and implemented by controller actions, request/response validation around the adapter events, the OpenAPI schema and Swagger UI, oRPC kept behind the RestEngine interface, contracts converted from oRPC ones with fromORPCContract, routesOf giving the webserver sandbox a typed method for each contract, the schema of the base specs. |
| [web/throttler.md](/.agents/context/web/throttler.md) | The throttler module: named limits from the configuration changed by decorators, what a count is keyed by, the storage contract and why it is not the cache, where it acts and why before the guards, the headers, the events that replace subclassing. |
| [web/webserver.md](/.agents/context/web/webserver.md) | The webserver module: the web process and the HTTP server it owns, controllers and route decorators, middlewares and their ordering, the adapter contract and what stays out of it, the base request and response, and what a change ripples into. |

## Sandboxes

The published test helpers that run a real application.

| Doc | Summary |
|---|---|
| [sandbox/sandbox.md](/.agents/context/sandbox/sandbox.md) | How @alliage/sandbox runs a real application for a test: the scenario and its config file, the linked node_modules, generated alliage-modules.json, how alliage-scripts is located, and the traps. |
| [sandbox/webserver-sandbox.md](/.agents/context/sandbox/webserver-sandbox.md) | WebserverSandbox: starts the web process of a sandboxed app on a free port, knows it is ready when the port accepts connections, exposes an HTTP client and requests typed by the routes of the application; the errors of a server that does not start. The adapter conformance cases: what they pin and how they are built. |

## Distribution

How applications are created: the templates and `create-alliage-app`.

| Doc | Summary |
|---|---|
| [distribution/create-app-cli.md](/.agents/context/distribution/create-app-cli.md) | create-alliage-app: the sparse clone of dists/, its options and defaults, package manager detection, why it is CommonJS, and what only reaches users after a release. |
| [distribution/templates.md](/.agents/context/distribution/templates.md) | The application templates of dists/: what they contain, why they are outside the workspace and pin published versions, .common, what ships to users, and how they are tested against local packages. |

## Website

The documentation website.

| Doc | Summary |
|---|---|
| [website/overview.md](/.agents/context/website/overview.md) | The Docusaurus website: the learning path (start, concepts, tutorials) and the rules its pages follow, where pages and the sidebar live, the theme (design tokens, fonts, home page), the build constraints (broken links, Docusaurus version), and how it is deployed to alliage-framework.github.io. |

## Skills

Procedures. Each `SKILL.md` carries `when-to-use` in its front matter; `.claude/skills` points here.

| Skill | Does |
|---|---|
| [add-config-option](/.agents/skills/add-config-option/SKILL.md) | Add or change a configuration option of a module — Zod schema, default file in base-files, use in the module, templates, integration scenarios, README and tutorials. |
| [add-integration-test](/.agents/skills/add-integration-test/SKILL.md) | Add an integration scenario that runs a real Alliage application with the sandbox — scenario directory, sandbox config, dependencies of the suite, assertions on output or HTTP. |
| [add-module](/.agents/skills/add-module/SKILL.md) | Add a new Alliage module package to the monorepo — package manifest and alliageManifest, tsconfig and Vitest files, module class, release group, tests and docs. |
| [add-queue-adapter](/.agents/skills/add-queue-adapter/SKILL.md) | Add a queue adapter for a message broker — the module package, the methods of AbstractQueueAdapter and the three outcomes of a delivery, the native doors, the conformance cases against a real broker, CI, tests and docs. |
| [add-module-event](/.agents/skills/add-module-event/SKILL.md) | Add an event to a module — its class declared once with defineEvent (name, payload, writable fields), emission at the right point, tests, README and docs. |
| [add-webserver-adapter](/.agents/skills/add-webserver-adapter/SKILL.md) | Add a webserver adapter for an HTTP library — the module package, the two methods of AbstractAdapter, the Request and Response subclasses, the conformance cases, tests and docs. |
| [add-website-page](/.agents/skills/add-website-page/SKILL.md) | Add or change a page of the documentation website — Markdown file, sidebar entry, links, local preview and build. |
| [release-packages](/.agents/skills/release-packages/SKILL.md) | Publish one or several release groups through the manual Release workflow — pre-flight checks, dry run, real run, and what to verify afterwards. |
| [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md) | Bring the agent docs in line with a change — update the owning leaf, add or split leaves, refresh the context index and AGENTS.md pointers, run docs:check. |
| [update-templates](/.agents/skills/update-templates/SKILL.md) | Change the application templates of dists/ — sources, config, module list, dependency versions — and verify them against the local packages before they reach users. |
