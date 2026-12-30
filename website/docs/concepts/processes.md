---
sidebar_position: 7
title: Processes
---

# Processes

> **The question this page answers:** what does `alliage-scripts run` actually run?

## An application can do several things

A real application is rarely a single program. The same codebase serves HTTP requests, runs a nightly import, exposes a maintenance command. In Alliage each of these entry points is a **process**, and you choose which one to start:

```bash
yarn alliage:run web              # start the web server
yarn alliage:run import-users     # run the import, then exit
```

All the processes of an application share the same modules, services and configuration. Only the entry point differs.

Processes are brought by the `@alliage/process-manager` module. It is the one that reacts to the `run` script: it reads the name you typed, finds the matching process and executes it.

## Writing a process

A process is a [service](./services.md) that extends `AbstractProcess`:

```typescript title="src/processes/say-hello.ts"
import { Arguments, CommandBuilder } from "@alliage/framework";
import { AbstractProcess } from "@alliage/process-manager";
import { Service } from "@alliage/service-loader";

@Service("say_hello_process")
export default class SayHelloProcess extends AbstractProcess {
  getName() {
    return "say-hello";
  }

  configure(config: CommandBuilder) {
    config
      .addArgument("name", { type: "string", describe: "Your name" })
      .addOption("language", { type: "string", describe: "The language to use", default: "en" });
  }

  async execute(args: Arguments) {
    process.stdout.write(`Hello, ${args.get("name")}!\n`);
    return true;
  }
}
```

| Method | Role |
|---|---|
| `getName()` | The name typed on the command line. Required. |
| `configure()` | Declares the arguments and options the process accepts. Optional. |
| `execute()` | The work itself. Returns `true` on success, `false` on failure. Required. |
| `terminate()` | Releases what `execute()` opened. Optional. |

```bash
yarn alliage:run:dev say-hello Ada --language=fr
```

Two names are involved, and they are not the same thing: `say_hello_process` is the name of the **service** in the container, `say-hello` the name of the **process** on the command line.

### Arguments

A process never reads `process.argv`. It describes what it expects in `configure()`, and receives the parsed values in `execute()`. In exchange it gets validation and a help screen for free:

```bash
yarn alliage:run:dev say-hello --help
```

Run without a process name, or with a name that does not exist, the command lists the available processes.

## The life of a process

```text
alliage-scripts run say-hello Ada
  │
  ├─ find the process named "say-hello"
  ├─ PreConfigureEvent  → configure() → PostConfigureEvent
  ├─ parse the remaining arguments
  ├─ PreExecuteEvent    (a listener may replace the process)
  ├─ execute()
  ├─ PreTerminateEvent  → terminate() → PostTerminateEvent
  ├─ PostRunEvent
  └─ exit with code 0 or 1
```

Each `Pre…`/`Post…` name is an event you can [listen to](./events.md#listening-to-an-event). They are events of `@alliage/process-manager`, except `PostRunEvent`: it is the last event of the [`run` script](./lifecycle.md#from-four-events-to-a-lifecycle), which the process manager emits itself since it ends the command.

### The exit code is the result

The value returned by `execute()` becomes the exit code of the command: `0` for `true`, `1` for `false`. A script or a CI pipeline calling your process knows whether it worked. An error that nobody catches also ends with `1`, after `terminate()` has run.

### `terminate()` always runs

Whatever the reason the process stops (it finished, it failed, it threw, the user pressed `Ctrl+C`, the system sent `SIGTERM`), `terminate()` is called once before the program exits. This is where connections are closed and files flushed. Do not put cleanup code after the work in `execute()`: it would be skipped on every path but the happy one.

## Long-running processes

A process that prints a line finishes by itself. A server does not: it must stay alive until someone stops it. Such a process returns a promise that only settles on shutdown:

```typescript
async execute() {
  this.server = startServer();
  return this.waitToBeShutdown();
}

async terminate() {
  await this.server.close();
}
```

`waitToBeShutdown()` keeps the process running until a signal arrives or until something calls `shutdown(success)` on it. The web process of `@alliage/webserver` is written exactly this way, which is why `Ctrl+C` stops the server cleanly.

## What to remember

- A **process** is an entry point of the application, chosen by name with `alliage-scripts run <name>`.
- It is a **service extending `AbstractProcess`**: `getName()`, `configure()`, `execute()`, `terminate()`.
- `execute()` returns a **boolean** that becomes the **exit code**.
- **`terminate()`** runs on every exit path; long-running processes return **`waitToBeShutdown()`**.

**Practise it:** [Making meaningful command names](../tutorial/meaningful-command-names.md) and [Adding user interaction](../tutorial/adding-user-interaction.md) in the CLI tutorial.

Next: the difference between running the application on your machine and in production.
