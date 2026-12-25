# `@alliage/typescript`

Alliage Framework module allowing to write your code in TypeScript.

## Dependencies

This module requires the following modules to work correctly:

- `@alliage/di`
- `@alliage/lifecycle`
- `@alliage/builder`
- `@alliage/config-loader`
- `@alliage/module-installer`

## Getting started

### Install package

Run the following command to install the package:

```bash
yarn install @alliage/typescript
```

Then install the module in your application, if your package manager did not do it:

```bash
alliage-scripts install @alliage/typescript --env=development
```

The module is registered in the `alliage-modules.json` file, and the installation sets your project up:

- a `tsconfig.json` file is created at the root of your project;
- the `typescript` build task is added to your `config/builder.yaml` ([Compile for production](#compile-for-production));
- the `basePath` of your `config/services.yaml` is replaced, if you accept it ([Service loader](#service-loader)).

It includes `src` and the `alliage-modules.d.ts` file that `@alliage/module-installer` generates, which types the names of the services of your modules; keep that file included if you change it. You can update the rest to fit your needs. If you want to know more about this file, you can read the official TypeScript [documentation](https://www.typescriptlang.org/docs/handbook/tsconfig-json.html).

### Run in dev mode

In dev mode, you'll want your code to be directly interpreted on the fly without having to compile it first.

To do so, update the "alliage:run:dev" script in your `package.json` to make it run the following command:

```bash
alliage-scripts run --use-typescript --env=development
```

The command ends with the exit code of what it runs: a failing build or process fails it too.

### Compile for production

To compile the code for production, the installation adds the following task to your `config/builder.yaml` file, keeping the tasks that are already there:

```yaml
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: './tsconfig.json'
```

It is added once: change it or remove it as you wish, the next versions of the module leave it as you made it.

### Service loader

If you're using the `@alliage/service-loader` module, your `config/services.yaml` must load the services from the right directory depending on the context. The installation sets its `basePath` configuration variable like so:

```yaml
basePath: '$(ALLIAGE_TS_SERVICES_BASEPATH?dist)'
```

As this replaces the value you had, the installation asks first. Without a terminal to ask on (a `postinstall` script, a CI), nothing is replaced and the output says so: make the change yourself, or install the module again with `--force --yes`. The same goes if `@alliage/service-loader` is installed after this module.

This way in dev mode (and especially when you use the `--use-typescript` option) the `ALLIAGE_TS_SERVICES_BASEPATH` env variable will target the folder where the uncompiled version of your code is located whereas, in production mode, it will fallback on the `dist` folder which, as configured by default in the `tsconfig.json`, will contain the compiled version of your code.

## Advanced usage

### Custom config path

If you want to put your `tsconfig.json` somewhere else or just rename it you just have to add the `--ts-project=/path/to/your/config` option in the `alliage:run:dev` script.

### Custom service base path

If your services are not located under the `src` folder you can add `--ts-services-basepath=/path/to/your/services` in the `alliage:run:dev` script.

