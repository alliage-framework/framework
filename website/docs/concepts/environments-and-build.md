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

Four tasks are available out of the box:

| Task | Provided by | Does |
|---|---|---|
| `typescript` | `@alliage/typescript` | Compiles a TypeScript project |
| `shell` | `@alliage/builder` | Runs a shell command |
| `config` | `@alliage/builder` | Compiles the configuration files ([below](#compiling-the-configuration)) |
| `services` | `@alliage/service-loader` | Compiles the list of the services ([below](#compiling-the-list-of-services)) |

Tasks run one after the other, and a task that fails stops the build.

A task is, once again, a [service extending a base class](./services.md#all-the-services-of-this-kind), here `AbstractTask`. A module, or your own application, adds a build step by registering one; the builder finds it by its name.

### Compiling the configuration

Your code is not the only thing that can be prepared ahead. Reading YAML files is work done at every start: a parser to load, files to parse. The `config` task does it once, during the build, and writes each configuration file as a JavaScript file:

```yaml title="config/builder.yaml"
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: "./tsconfig.json"
  - name: config
    description: Compile the configuration
    params: {}
```

```js title="dist/config/parameters.mjs"
export default (env) => ({
  "api": {
    "url": env.string("API_URL"),
    "timeout": env.number("API_TIMEOUT", "3000"),
  },
});
```

The same split as for your code then applies, with nothing to configure:

- in **`development`**, the application reads `config/*.yaml`, the files you are editing;
- in **any other environment**, it reads `dist/config/*.mjs` when the build wrote them, and the YAML files otherwise.

Look at what the [placeholders](./configuration.md#values-that-depend-on-where-the-application-runs) became: calls that read the environment **when the application starts**. The build knows nothing of the machine the application will run on, and the configuration is validated at startup exactly as before.

:::caution[Once built, the compiled files are the ones that count]
Outside of `development`, a YAML file changed after the build has no effect until you build again, just like a TypeScript file.
:::

The task is optional, and the starter application does not list it: add it to `config/builder.yaml` when you want it. The details are in the [README of `@alliage/config-loader`](https://github.com/alliage-framework/framework/tree/beta/packages/config-loader#compiling-the-configuration-for-production).

### Compiling the list of services

One more thing is worked out at every start: [which files hold your services](./services.md). `config/services.yaml` gives patterns, and the directory has to be searched for the files matching them. The `services` task does the search once, and writes a file that imports them all:

```yaml title="config/builder.yaml"
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: "./tsconfig.json"
  - name: config
    description: Compile the configuration
    params: {}
  - name: services
    description: Compile the list of services
    params:
      basePath: dist
```

```js title="dist/alliage-services.mjs"
import * as file0 from "./processes/main.js";

export default [
  ["processes/main.js", file0],
];
```

`basePath` is the directory the built application loads its services from, and the task comes **after** `typescript`: it lists what the compilation wrote. As for the configuration, `development` keeps searching the directory, and the other environments read the compiled list when the build wrote it. A service added after the build is not loaded until you build again.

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
- The **`config`** task compiles the configuration too: YAML files in development, `dist/config/` elsewhere, environment variables still read at startup.
- The **`services`** task compiles the list of the files holding your services, so that production does not search for them.

**Practise it:** [Production and customization](../tutorial-rest-api/production-and-customization.md) in the REST API tutorial.

Next: how to make sure all of this keeps working.
