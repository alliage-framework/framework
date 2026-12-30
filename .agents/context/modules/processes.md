---
name: modules-processes
description: 'What alliage-scripts run does: how a process is selected and configured, its return value and exit code, signals, shutdown of long-running processes.'
---

# Processes

`packages/process-manager` handles `RunEvent`. A **process** is a
service extending `AbstractProcess`; `alliage-scripts run <name>` runs the one
whose `getName()` matches.

```ts
@Service('main_process')
export default class MainProcess extends AbstractProcess {
  getName() { return 'main'; }
  configure(config: CommandBuilder) { config.addArgument('who', { type: 'string' }); }
  async execute(args: Arguments, env: string) { return true; }
  async terminate(args, env, signal, payload) {}
}
```

## One run

1. The processes are collected with `getAllInstancesOf(AbstractProcess)`; the
   names are the allowed values of the `process` argument. An unknown or
   missing name prints the help and exits with code 1.
2. `PRE_CONFIGURE` → `process.configure(builder)` → `POST_CONFIGURE`, then the
   remaining arguments are parsed with that builder
   ([arguments](/.agents/context/framework/scripts.md#parsing-arguments)).
3. `PRE_EXECUTE` — writable: a listener can replace the process.
4. Handlers are installed for `SIGINT`, `SIGTERM`, `uncaughtException` and
   `unhandledRejection`.
5. `execute()` is awaited. Its boolean result becomes `SUCCESS_SHUTDOWN` or
   `FAILURE_SHUTDOWN`.
6. Shutdown, for whatever reason: `PRE_TERMINATE` → `process.terminate(…)` →
   `POST_TERMINATE` → the lifecycle's `POST_RUN` → `LoggerFactory.flush()` →
   `process.exit(0 or 1)`.

It tells the run under the `process-manager` scope: `Process starting`,
`Process stopping` with its `reason` (the signal without its prefix:
`SIGTERM`, `SUCCESS_SHUTDOWN`, `UNCAUGHT_EXCEPTION`…) — at `error` level with
the error when the reason is a failure — and `Process stopped` with the exit
code and the duration.

## What this implies

- **The process manager always ends with `process.exit`.** Exit code 0 for
  `SIGINT`, `SIGTERM` and a `true` result; 1 for a `false` result, an uncaught
  exception or an unhandled rejection. Nothing scheduled after `execute()`
  resolves will run: its listener of `RunEvent` never returns, so a listener
  of `RunEvent` called after it is not reached, and the lifecycle never gets
  to emit `POST_RUN`.
- **So it emits `PostRunEvent` itself**, with what `RunEvent` carried, right
  after `POST_TERMINATE`: an application counts on the event that closes what
  `PRE_RUN` opened, whether or not it runs processes. It is emitted where the
  lifecycle would have emitted it, when the run got to its end: not after an
  unknown process name, nor when the termination threw. A listener of it that
  throws is handled as a termination that fails (below), since nothing else
  would end the process.
- **A long-running process returns `this.waitToBeShutdown()`** from
  `execute()` — a promise resolved by `shutdown(success)`. The web process does
  exactly that; `terminate()` is where it closes the server.
- `terminate()` runs on every exit path, signals included: release resources
  there, not after `execute()`.
- **It runs once.** While a process is being terminated, another signal or
  error is ignored: starting the termination over made `terminate()` fail
  (a server cannot be closed twice), which came back as an unhandled rejection.
  The ignored signal is logged at `debug`. An error thrown by the termination
  itself is logged (`Process termination failed`), or printed when the logger
  would drop it, and the process exits with code 1.
- An uncaught error anywhere in the process goes through `terminate()` and
  exit code 1. `Process stopping` carries it, so it is told even without the
  [error handler](/.agents/context/modules/error-handler.md), a separate
  module whose job is to display it; with both, the error is in two records.
- A process name is public API (`web`, `rest:dump-schema`): scripts and
  documentation call it.

## Related

- [modules/service-loading.md](/.agents/context/modules/service-loading.md)
- [modules/error-handler.md](/.agents/context/modules/error-handler.md)
- [web/webserver.md](/.agents/context/web/webserver.md)
