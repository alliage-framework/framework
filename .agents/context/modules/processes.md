---
name: modules-processes
description: 'What alliage-scripts run does: how a process is selected and configured, its return value and exit code, signals, shutdown of long-running processes.'
---

# Processes

`packages/process-manager` handles `RUN_EVENTS.RUN`. A **process** is a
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
   `POST_TERMINATE` → `process.exit(0 or 1)`.

## What this implies

- **The process manager always ends with `process.exit`.** Exit code 0 for
  `SIGINT`, `SIGTERM` and a `true` result; 1 for a `false` result, an uncaught
  exception or an unhandled rejection. Nothing scheduled after `execute()`
  resolves will run, and `POST_RUN` listeners are not reached.
- **A long-running process returns `this.waitToBeShutdown()`** from
  `execute()` — a promise resolved by `shutdown(success)`. The web process does
  exactly that; `terminate()` is where it closes the server.
- `terminate()` runs on every exit path, signals included: release resources
  there, not after `execute()`.
- **It runs once.** While a process is being terminated, another signal or
  error is ignored: starting the termination over made `terminate()` fail
  (a server cannot be closed twice), which came back as an unhandled rejection.
  An error thrown by the termination itself is printed and the process exits
  with code 1.
- An uncaught error anywhere in the process goes through `terminate()` and
  exit code 1; printing it is the
  [error handler](/.agents/context/modules/error-handler.md)'s job, a separate
  module.
- A process name is public API (`web`, `rest:dump-schema`): scripts and
  documentation call it.

## Related

- [modules/service-loading.md](/.agents/context/modules/service-loading.md)
- [modules/error-handler.md](/.agents/context/modules/error-handler.md)
- [web/webserver.md](/.agents/context/web/webserver.md)
