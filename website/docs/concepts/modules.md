---
sidebar_position: 2
title: Modules
---

# Modules

> **The question this page answers:** what is a module, and how does an application get its features from them?

## A module is a listener

Stripped of everything optional, a module is a class that tells the kernel which of its four events it wants to hear about:

```typescript title="src/modules/hello-module.ts"
import { AbstractModule } from "@alliage/framework";

export default class HelloModule extends AbstractModule {
  getKernelEventHandlers() {
    return {
      init: this.onInit,
      run: this.onRun,
    };
  }

  onInit = async () => {
    console.log("Getting ready");
  };

  onRun = async () => {
    console.log("Running");
  };
}
```

Registered in an application, this module prints `Getting ready` for every command, and `Running` for `alliage-scripts run` only. There is nothing more to the mechanism: `@alliage/di`, the module that brings dependency injection, is written the same way.

:::info[You will rarely write this]
Real modules extend a richer base class, `AbstractLifeCycleAwareModule`, that you will meet in [Scripts and the lifecycle](./lifecycle.md). The bare version is shown here because it is the whole contract between the kernel and a module.
:::

## The list of modules

The modules of an application are the entries of `alliage-modules.json`, at its root:

```json title="alliage-modules.json"
{
  "@alliage/di": {
    "module": "@alliage/di",
    "deps": [],
    "envs": [],
    "hash": "8d3439bf3f757e19db89288afbcfdd07"
  },
  "@alliage/lifecycle": {
    "module": "@alliage/lifecycle",
    "deps": ["@alliage/di"],
    "envs": [],
    "hash": "8d3439bf3f757e19db89288afbcfdd07"
  },
  "@alliage/builder": {
    "module": "@alliage/builder",
    "deps": ["@alliage/config-loader", "@alliage/di", "@alliage/lifecycle", "@alliage/module-installer"],
    "envs": ["development"],
    "hash": "8d3439bf3f757e19db89288afbcfdd07"
  }
}
```

| Key | Meaning |
|---|---|
| `module` | What to import: a package name, or a path such as `./src/modules/hello-module.ts` for a module of your own application. |
| `deps` | The modules that must be loaded **before** this one. |
| `envs` | The environments this module is limited to. Empty means all of them. |
| `hash` | Written by the installer to remember which version it installed. |

### Order matters, and `deps` decides it

The kernel loads a module after everything listed in its `deps`. Because the handlers run in that same order, a module can count on the work of its dependencies: `@alliage/lifecycle` depends on `@alliage/di` because it needs the service container to exist.

### Some modules only exist in development

`@alliage/builder` compiles the application. In production there is nothing left to compile, so its `envs` is `["development"]` and it is skipped everywhere else: it is not even imported. The only way around `envs` is `deps`: a module that a loaded module depends on is always loaded. You will see how the environment is chosen in [Environments and the build](./environments-and-build.md).

## The modules of the starter application

Here are the twelve modules of the application you created, grouped by what they give you. Every name in the right-hand column is a concept explained in the next pages.

| Module | What it brings |
|---|---|
| `@alliage/di` | The **service container**: the object that builds your classes and gives them what they need. |
| `@alliage/lifecycle` | The **event manager**, and the detailed events of each command. |
| `@alliage/config-loader` | Loading and validation of the YAML files of `config/`. |
| `@alliage/parameters-loader` | `config/parameters.yaml`, for your own settings. |
| `@alliage/service-loader` | Discovery of the classes you mark with `@Service`. |
| `@alliage/events-listener-loader` | The ability for your services to listen to events. |
| `@alliage/process-manager` | **Processes**: what `alliage-scripts run <name>` executes. |
| `@alliage/logger` | **Logs**: what the application tells about what it does, and where it goes. |
| `@alliage/error-handler` | The report of uncaught errors: readable in your terminal, logged once the application runs. |
| `@alliage/builder` *(development)* | **Build tasks**: what `alliage-scripts build` executes. |
| `@alliage/typescript` *(development)* | The TypeScript build task, and running the sources directly. |
| `@alliage/module-installer` *(development)* | What `alliage-scripts install` executes. |

The `web` and `rest` templates add three more: `@alliage/webserver`, `@alliage/webserver-express` and `@alliage/rest-api` ([Web applications](./web.md)).

Take any of them out and the corresponding feature is simply gone. Nothing else breaks, unless another module lists it in its `deps`.

## Adding a module

Adding a feature to an application takes two steps: getting the package, and registering it.

```bash
yarn add @alliage/webserver
yarn alliage:install @alliage/webserver
```

:::note
With Yarn 1, the second command runs by itself after `yarn add`, thanks to a `postinstall` script of the templates. With another package manager, run it yourself.
:::

`alliage:install` reads the **manifest** that every module declares in its `package.json`, and does three things with it:

1. **installs the module's own dependencies** first, so the order is always right;
2. **sets your application up**: it copies the module's default files, typically a configuration file such as `config/webserver.yaml`, and can add what the module needs to the configuration of another one;
3. **registers it** in `alliage-modules.json`, and regenerates `alliage-modules.d.ts`.

Installing twice is harmless: a module whose version has not changed is skipped, and what you wrote is never overwritten without a question. When a new version of a module changes one of its default files, a file you never touched follows it; for one you modified, the differences are shown and you decide.

### Every module at once, and in your CI

Without a package name, the command installs every module your `package.json` depends on that is not installed yet, or not in its current version:

```bash
yarn alliage:install
```

With `--check` it changes nothing: it tells what is not installed, and fails if anything is. That is what to run in a CI, where a forgotten `alliage:install` would otherwise only show up when the application starts.

```bash
yarn alliage:install --check
```

### Removing a module

In the opposite order: undo the installation while the package is still there, then remove the package.

```bash
yarn alliage:install @alliage/webserver --remove
yarn remove @alliage/webserver
```

The command refuses if another module of your application depends on this one. Otherwise it removes the registration and what the installation brought, and asks before removing a file you modified. `--yes` and `--no` answer such questions beforehand; without a terminal to ask on, the answer is no.

Everything the command accepts is in the [README of the module installer](https://github.com/alliage-framework/framework/tree/beta/packages/module-installer#usage).

### What is `alliage-modules.d.ts`?

A generated file that tells TypeScript which services and configuration values your modules provide, so that their names are checked and autocompleted in your code. You never edit it; commit it next to `alliage-modules.json`.

## Your application can have modules too

A module does not have to be an npm package. Any class of your application can be registered by its path:

```json title="alliage-modules.json"
{
  "hello-module": {
    "module": "./src/modules/hello-module.ts",
    "deps": [],
    "envs": []
  }
}
```

Run `alliage-scripts install` afterwards: it rewrites `alliage-modules.d.ts`, and the names of what your module provides are typed like those of any other.

This is rarely needed: most of what an application wants to do is possible with services and event listeners, which are simpler. A module becomes the right tool when you need to act during the initialization itself, or when you want to share a feature between applications. The [module tutorial](../tutorial-module/overview.md) builds one from scratch.

## What to remember

- A **module** is a class that reacts to the kernel's events.
- **`alliage-modules.json`** is the list of the modules of an application, with their load order (`deps`) and their environments (`envs`).
- **`alliage-scripts install <package>`** registers a module and copies its default configuration; without a package it installs everything your project depends on, and `--remove` undoes it.
- The starter application is nothing more than eleven small modules.

Next: what the kernel's events are, and what the modules do with them.
