---
name: modules-logging
description: 'The logger module: where it sits and why, loggers and scopes, what is kept until the configuration is applied, how records reach the transports, the engine that hides pino, the narration of the modules below it, and the rules for writing logs in a module.'
---

# Logging

`packages/logger`. Public API and options: `packages/logger/README.md`.

```ts
defineService('web-process', WebProcess, [logger('webserver')]); // its own Logger
this.log.info('Server started', { port });                       // constant message, data in fields
serviceContainer.getInstanceOf(LoggerFactory).bind({ requestId }); // every record of this branch
```

## Where it sits

```text
framework ← di ← lifecycle ← config-loader, module-installer ← logger ← every other module
```

As low as a module can be while having an ordinary `config/logger.yaml`:
it depends on `config-loader` for that file (`defineConfig`, placeholders,
the JSON Schema), and on `module-installer` because it copies a file. The
alternative, below `config-loader`, needed a hand-made configuration
definition and a build cycle to generate its schema.

The price: `di`, `lifecycle`, `config-loader` and `module-installer` cannot
log. The logger **narrates** the last three from their events
([below](#narration)); `framework` and `di` emit none and stay silent.

A module that logs lists it like any other dependency: `peerDependencies`,
`devDependencies`, and the manifest's `dependencies`. Today: `service-loader`,
`events-listener-loader`, `process-manager`, `builder`, `error-handler`,
`webserver` and `rest-api`; what each one logs is in its
README. Not at all:
`parameters-loader` (its file is told by the narration of `config-loader`)
and `typescript` (the process that re-executes the command ends during the
kernel `init`, before any service exists, and its build task is told by the
builder).

Consequence for everything that starts an application: **the logger must be
registered, with its `config/logger.yaml`**, as soon as one of those modules
is — an integration scenario lists it in `alliageModules`
([sandbox](/.agents/context/sandbox/sandbox.md#a-scenario)), a template in
its `alliage-modules.json`.

## Loggers, scopes, fields

- `LoggerFactory` (service `logger_factory`) is the one shared object: levels,
  outputs, bound fields. A `Logger` is a scope, optional fields and a
  reference to it; `getLogger()` builds one each time, there is nothing to
  cache.
- `logger(scope)` is a [`derived`](/.agents/context/modules/dependency-injection.md#how-it-behaves)
  dependency on the factory: each service gets its own logger, with a scope
  written explicitly. A scope is **public API** (applications filter on it), so
  it is never derived from a class name, which a refactoring changes.
- A scope covers what is under it, on segment boundaries (`isInScope`):
  `rest-api` covers `rest-api.validation`, not `rest-api-client`. The level of
  a scope is the one of the closest configured scope, cached per scope until
  the levels change.
- `bind()` keeps its fields in a
  [`BranchState`](/.agents/context/modules/dependency-injection.md#branches):
  that is what makes a request's fields appear in what every singleton logs
  during that request. The state belongs to the factory, so it is shared by
  every scope. The web server forks a branch per request and binds its
  `requestId`
  ([how](/.agents/context/web/request-pipeline.md#logs-and-the-branch-of-a-request));
  anything else that handles units of work at the same time (jobs, messages)
  does the same.
- Fields are merged in this order, the later replacing the earlier: `fields`
  of the configuration, bound fields, fields of the logger (`child`), fields
  of the call.

## From a call to a line

```text
Logger.info()
  → LoggerFactory.log()    level of the scope checked first: nothing is built for a record nobody wants
      not configured yet → kept
      configured →
        fields of the configuration added
        processors (AbstractLogProcessor), in the order the container returns them; null drops the record
        redaction
        every transport whose scopes and level accept the record → its writer
```

- **Until it is configured, the factory keeps every record**, at every level:
  it does not know the levels yet. `configure()` writes them through the
  same path, filtered by the levels it just received, with the time they were
  logged at.
- **Configuration happens on `PostInitEvent`**, not `InitEvent`: the transports and
  processors are found with `getAllInstancesOf`, and those of the application
  are only registered by the service loader on `InitEvent`.
- **A process that ends unconfigured** (invalid configuration, a module that
  throws) writes the kept records from `warn` up as JSON on stderr, from a
  listener of the process `exit` event. Lower levels are dropped: nothing says
  which level was asked for, and the suites that assert on stderr rely on it.
  There is **one listener for the whole process** and a set of unconfigured
  factories (`src/index.ts`): an installation builds a module for every
  [nested script](/.agents/context/modules/module-installer.md#phases), and a
  listener each would exceed Node's limit and print a warning.
- **Redaction is done here, not by the engine**, on a copy
  (`src/redact.ts`): a transport of the application receives records too, and
  must not get what the configuration said to hide. The copy keeps the
  prototype and the non-enumerable properties, read from the original — an
  error stays an error, and its `stack` cannot be read from a clone.
- A transport entry is `type`, `level`, `scopes`, and the rest: the rest is
  validated by the transport's own Zod schema at configuration time
  (`TransportParamsValidationError`), which is why the configuration schema
  is a `z.looseObject` there.
- **Logs go to stderr by default.** stdout is what a process prints for its
  caller: `rest:dump-schema` must stay pure JSON, and tests read results there.
- **Writers are synchronous.** The process manager ends with `process.exit`;
  a record written asynchronously right before would be lost. `LogWriter.flush`
  exists for the transports of applications that cannot be, and
  `LoggerFactory.flush()` awaits them: the process manager calls it before
  each `process.exit`.

## The engine

`AbstractLoggerEngine` (`src/engine/abstract-engine.ts`) turns records into
lines: `createWriter({ destination, format })`. The built-in transports get it
with `instanceOf(AbstractLoggerEngine)`, the way the web process gets its
adapter, so another engine is another service.

`src/engine/pino/` is the implementation, and the **only** place allowed to
import `pino` or `pino-pretty` (an ESLint `no-restricted-imports` rule, as for
[oRPC](/.agents/context/web/rest-api.md#orpc-stays-behind-an-interface)).
Nothing of pino is public: the `logger_engine` definition is typed as the
abstract class, the keys of `config/logger.yaml` and the shape of a line
(`level` as a name, `time` as ISO 8601, `scope`, the fields, `message`) are
this module's. Check `dist/**/*.d.ts` after a change to the engine.

- JSON goes through a pino instance writing to a synchronous destination;
  errors among the fields are serialized there (`errWithCause`).
- `pretty` calls pino-pretty's `prettyFactory` directly and writes the string:
  used as a stream, pino-pretty is asynchronous.
- A field named `level`, `time`, `scope` or `message` is dropped rather than
  written twice in the object.
- Colors only on a terminal that has them (`hasColors()`), never in a file.

## Narration

`src/narrator.ts` listens to the events of `lifecycle`, `config-loader` and
`module-installer` and logs under **their** scope; the table is in the README.

- Milestones (`Script starting`, `Configuration loaded`, `Script done`) are
  `info`, except in an installation, where each nested script would repeat
  them: they are `debug` there, and `Module installed` is the `info` line
  (`Module uninstalled` for a removal, which is a single script).
  The service loader follows the same rule for `Services loaded`: any module
  logging a milestone during the initialization checks
  `event.getContext() === INITIALIZATION_CONTEXT.INSTALL`.
- `Initialization done` is logged on `PreInstallEvent` / `PreBuildEvent` /
  `PreRunEvent`, not on `PostInitEvent`: the modules loaded after the logger
  still work on `PostInitEvent` (the events listeners are subscribed there).
- It never logs the content of a configuration, only names and paths.
- A step without an event cannot be told (an environment variable falling
  back to its default, a file that was not copied because it exists): add the
  event to the module rather than a hook to the logger.
- In an application that runs processes, `PostRunEvent` comes from the
  process manager, right before it exits
  ([processes](/.agents/context/modules/processes.md#what-this-implies)):
  `Script done` of a run is logged before `Process stopped`, and not at all
  when the name of the process is unknown or the termination fails.

## Writing logs in a module

The logs of an application are read as one story, by someone who was not
there. Each module tells its part:

| Level | What |
|---|---|
| `info` | A milestone someone operating the application wants: started, listening, done, stopping and why, stopped. A handful per run, none per item or per request unless that is the product (an access log). |
| `debug` | The steps: each file, service, route, task. |
| `trace` | Inside one step: each validation, each event. |
| `warn` | Anything the code handled silently: a fallback, a file skipped, a second signal ignored. **Every `catch` that does not rethrow logs.** |
| `error` | An operation that failed, with the `error` in a field. `fatal` when the process is going down. |

- **Constant message, data in fields**: `log.info('Task done', { task, durationMs })`.
  Field names are camelCase; durations are `durationMs`; an error is `error`.
- **Tell the outcome, not only the failure**: a start has an end, with what
  it produced (a count, a duration).
- **Never log a configuration value, a header, a body or an environment
  variable**; log names, counts, paths, status codes.
- The scope is the package's name without `@alliage/`, with sub-scopes for
  what an application may want to filter separately (`webserver.request`).
- Logging is not an extension point: what another module must be able to
  change stays an [event](/.agents/context/modules/lifecycle-events.md#writing-an-event).
- **Log or rethrow, not both.** An error that propagates is logged once, by
  whoever ends up with it (the error handler, as `fatal`): the builder does
  not log the task that fails, it lets the error say it.
- **A process never dies without a reason.** What explains a failure is
  logged when the logger can write it, and **printed as before when it
  cannot**: it is not configured yet, or the level is disabled (`silent`).
  The error handler (`handleError`) and the process manager (a termination
  that fails) both check `isConfigured()` / `isLevelEnabled()` and fall back
  to `console.error`. This is also what keeps a readable error for an invalid
  configuration, which fails before the logger is configured.
- In a module handler, get the logger from the container
  (`getInstanceOf(LoggerFactory).getLogger('<scope>')`); in a service, take
  `logger('<scope>')` as a dependency — unless the class is also built with
  `new` elsewhere (`ShellTask` is, by the TypeScript task): its constructor
  is public API.
- The class name a module logs (`listener` of the events listener loader,
  `controller` and `middlewares` of the web process) is `constructor.name` at
  run time. `@Service` wraps the class and names the wrapper
  `<Class>ServiceWrapper`; whether that name or the original one shows
  depends on what else decorates the class (listeners and middlewares show
  the wrapper under `tsx`, controllers the original). Do not rely on it.

## Tests

- Unit: `LoggerFactory` with a transport that keeps records in memory; the
  engine by writing to a temporary file, and to the standard streams through a
  spy on `fs.writeSync` (the destination writes to the descriptor, not through
  `process.stderr`).
- Every integration scenario registers the logger, silent by default because
  the tests assert on the whole output: the scenarios that bring their own
  `config/logger.yaml` set `level: "$(LOG_LEVEL?silent)"`, and the core suite
  sets `LOG_LEVEL=silent` in its Vitest config for `main-scenario`, which gets
  the default file by installing the modules. A test that looks at the logs
  sets `LOG_LEVEL` and parses stderr.
- `integration-tests/core`: the `Logging` tests of `application-scenario`
  cover the story of a run with every module; `main-scenario` covers the
  installation (the logger comes as a dependency) and its narration.

## Related

- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [modules/processes.md](/.agents/context/modules/processes.md)
