---
sidebar_position: 1
title: Your first application
---

# Your first application

Before any theory, let's get an application running. It takes a few minutes, and every concept page that follows points back to the files you are about to create.

## Create it

```bash
npx @alliage/create-app-cli@beta standard my-app
cd my-app
```

The command copies the `standard` application template into `my-app` and installs its dependencies. There are two other templates, `web` and `rest`, which you will meet later.

## Run it

```bash
yarn alliage:run:dev main
```

```text
[10:42:07.120] INFO: (lifecycle) Script starting {"script":"run","environment":"development"}
[10:42:07.141] INFO: (config-loader) Configuration loaded {"files":4}
[10:42:07.163] INFO: (service-loader) Services loaded {"files":1,"services":1}
[10:42:07.170] INFO: (process-manager) Process starting {"process":"main"}
Hello, Alliage!
[10:42:07.171] INFO: (process-manager) Process stopping {"process":"main","reason":"SUCCESS_SHUTDOWN"}
[10:42:07.172] INFO: (lifecycle) Script done {"script":"run","durationMs":52}
[10:42:07.172] INFO: (process-manager) Process stopped {"process":"main","exitCode":0,"durationMs":2}
```

One line comes from the application: `Hello, Alliage!`. The others are its **logs**: each part of the framework tells what it is doing, which you will learn to read and to write in [Logging](../concepts/logging.md). For now, notice that they already name most of what the next pages explain.

That is the whole application: a command named `main` that prints a line. The process stays alive and restarts when you change a file; stop it with `Ctrl+C`.

:::tip[Try it]
Open `src/processes/main.ts`, change the message and save. The new message is printed right away.
:::

## Look at what you have

```text
my-app/
├── alliage-modules.json      # the modules of the application
├── alliage-modules.d.ts      # their types, generated
├── config/
│   ├── builder.yaml          # how to build the application
│   ├── logger.yaml           # what is logged, and where
│   ├── parameters.yaml       # your own settings
│   └── services.yaml         # where your classes are
├── src/
│   └── processes/
│       ├── main.ts           # all the code of the application
│       └── __tests__/        # its unit test
├── integration-tests/        # a test running the real application
├── package.json
└── tsconfig.json             # (tooling files are left out)
```

Three places matter, and they are the three layers of every Alliage application:

1. **`alliage-modules.json`** lists the modules. This is where the features come from.
2. **`config/`** holds one YAML file per module that can be configured.
3. **`src/`** is your code.

### The code

```typescript title="src/processes/main.ts"
import { AbstractProcess } from "@alliage/process-manager";
import { Service } from "@alliage/service-loader";

@Service("main_process")
export default class MainProcess extends AbstractProcess {
  getName() {
    return "main";
  }

  async execute() {
    process.stdout.write("Hello, Alliage!\n");
    return true;
  }
}
```

Read the two `import` lines again. Nothing comes from `@alliage/framework`: the notion of *process* comes from one module, the notion of *service* from another. This is the first visible sign of how Alliage is built.

### The modules

Open `alliage-modules.json`. It has eleven entries, which look like this:

```json title="alliage-modules.json"
{
  "@alliage/lifecycle": {
    "module": "@alliage/lifecycle",
    "deps": ["@alliage/di"],
    "envs": [],
    "hash": "8d3439bf3f757e19db89288afbcfdd07"
  }
}
```

Eleven modules to print one line may look like a lot. It is the point: each of them does one small thing, and you can see all of them.

## What just happened?

When you typed `yarn alliage:run:dev main`, this is what took place. Don't try to memorize it; each line is the subject of one of the next pages.

| Step | What happened | Explained in |
|---|---|---|
| 1 | The `alliage-scripts run` command started the framework's **kernel**. | [The philosophy](../concepts/philosophy.md) |
| 2 | The kernel read `alliage-modules.json` and loaded the eleven **modules** in dependency order. | [Modules](../concepts/modules.md) |
| 3 | It announced the **`init`** then the **`run`** event; the modules reacted to them. | [Scripts and the lifecycle](../concepts/lifecycle.md) |
| 4 | One module found `MainProcess` through `config/services.yaml` and registered it as a **service**. | [Services and dependency injection](../concepts/services.md) |
| 5 | Another one loaded the files of `config/`. | [Configuration](../concepts/configuration.md) |
| 6 | Modules told each other what they were doing through **events**. | [Events](../concepts/events.md) |
| 7 | The process manager looked for a **process** named `main` and executed it. | [Processes](../concepts/processes.md) |
| 8 | Because the script runs in the `development` environment with `--use-typescript`, the TypeScript sources were executed directly, without a build. | [Environments and the build](../concepts/environments-and-build.md) |

## Your scripts

`package.json` gives a short name to the commands you will use all the time:

| Script | What it does |
|---|---|
| `yarn alliage:run:dev <process>` | Runs a process from the TypeScript sources, and restarts it on change |
| `yarn alliage:build` | Compiles the application into `dist/` |
| `yarn alliage:run <process>` | Runs a process from `dist/`, as production does |
| `yarn alliage:install <package>` | Registers a module you have added |
| `yarn test:unit` | Runs the unit tests |
| `yarn test:integration` | Runs the integration tests (build first) |

Keep this application around. The next pages use it to show each concept where it lives.
