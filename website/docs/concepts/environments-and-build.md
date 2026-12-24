---
sidebar_position: 8
title: Environments and the build
---

# Environments and the build

> **The question this page answers:** what changes between running the application on your machine and running it in production?

## The environment

Every `alliage-scripts` command runs in an **environment**, a simple name given with `--env`:

```bash
alliage-scripts run main --env=development
alliage-scripts run main                      # production
```

**The default is `production`.** This is deliberate: the safe, lean mode is the one you get when you say nothing, and development conveniences have to be asked for.

The environment has three effects:

1. **It selects the modules.** A module whose `envs` is `["development"]` in [`alliage-modules.json`](./modules.md#the-list-of-modules) is not loaded anywhere else (with one exception, [below](#development-only-modules)).
2. **It is given to the modules and to your processes**, which can adapt to it (`execute(args, env)`).
3. **It is available as a parameter** named `environment`, that any service can receive with `parameter("environment")`.

You are free to use other names (`staging`, `test`…). The framework gives no special meaning to them.

### Development-only modules

Three modules of the starter application are limited to `development`:

| Module | Why it is not needed in production |
|---|---|
| `@alliage/builder` | Production runs what has already been built. |
| `@alliage/typescript` | Production runs JavaScript. |
| `@alliage/module-installer` | Modules are installed while developing, not on the server. |

A module that the environment excludes is not even imported, so it does not have to be installed. This is why `@alliage/builder` and `@alliage/typescript` are `devDependencies` of your `package.json`: a production install leaves them out, and the application starts without them.

:::caution[A dependency is loaded whatever its environments]
There is one exception to the rule. A module listed in the `deps` of a module that is loaded is loaded too, even when its own `envs` says otherwise: a module cannot work without what it depends on.

`@alliage/module-installer` is in that case. Several modules that run in production, `@alliage/service-loader` among them, depend on it, so it is loaded in production as well. It must therefore be one of the `dependencies` of your `package.json`, not a `devDependency`. The templates declare it that way; in an application created from an older template, move it.
:::

## Sources and compiled files

Your code is written in TypeScript, in `src/`. Node.js runs JavaScript. There are two ways to bridge the gap, one for each situation.

### While developing: run the sources

```bash
yarn alliage:run:dev main
# alliage-scripts run main --env=development --use-typescript --watch
```

`--use-typescript`, an option added by `@alliage/typescript`, runs the TypeScript sources directly, with no build step. `--watch` restarts the process whenever a file changes.

### For production: build, then run

```bash
yarn alliage:build          # compiles src/ into dist/
yarn alliage:run main       # runs dist/, in the production environment
```

How does the application know whether to load `src/` or `dist/`? You have already met the answer, in `config/services.yaml`:

```yaml title="config/services.yaml"
basePath: "$(ALLIAGE_TS_SERVICES_BASEPATH?dist)"
```

Services are loaded from `dist` by default, and `--use-typescript` sets the environment variable that switches to `src`. No magic: a [configuration placeholder](./configuration.md#values-that-depend-on-where-the-application-runs) and one option.

## The build

`alliage-scripts build` follows the pattern you now know. The script only announces that it is time to build; `@alliage/builder` reacts by running, in order, the **tasks** listed in `config/builder.yaml`:

```yaml title="config/builder.yaml"
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: "./tsconfig.json"
  - name: shell
    description: Copy the assets
    params:
      cmd: "cp -r assets dist/assets"
```

Two tasks are available out of the box:

| Task | Provided by | Does |
|---|---|---|
| `typescript` | `@alliage/typescript` | Compiles a TypeScript project |
| `shell` | `@alliage/builder` | Runs a shell command |

Tasks run one after the other, and a task that fails stops the build.

A task is, once again, a [service extending a base class](./services.md#all-the-services-of-this-kind), here `AbstractTask`. A module, or your own application, adds a build step by registering one; the builder finds it by its name.

## From your machine to production

Putting it together, a deployment looks like this:

```bash
# Where you build
yarn install
yarn alliage:build
yarn test:unit && yarn test:integration

# Where it runs
yarn install --production
yarn alliage:run web        # production is the default environment
```

What production needs is `dist/`, `config/`, `alliage-modules.json`, `package.json` and the production dependencies: the build tools stay behind. The values that differ from one machine to the other come from [environment variables](./configuration.md#values-that-depend-on-where-the-application-runs).

## What to remember

- The **environment** is set with `--env` and is **`production` by default**.
- It decides **which modules are loaded**; build tools exist only in `development` and need not be installed in production.
- In development, **`--use-typescript --watch`** runs the sources; in production, the application runs the **`dist/`** produced by `alliage-scripts build`.
- The build is a list of **tasks** in `config/builder.yaml`.

**Practise it:** [Production and customization](../tutorial-rest-api/production-and-customization.md) in the REST API tutorial.

Next: how to make sure all of this keeps working.
