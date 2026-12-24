---
name: modules-configuration
description: 'How a module declares, validates and reads its YAML configuration; the JSON Schemas generated for editors; the load pipeline and its events; environment variable placeholders; parameters.yaml.'
---

# Configuration

`packages/config-loader` loads `config/<name>.yaml` files of the application,
validates them and stores each as a service container **parameter** named
`<name>`. `packages/parameters-loader` is the smallest use of it:
`config/parameters.yaml`, free-form, for the application's own values. Its
type is the `ApplicationParameters` interface, open by default, which an
application augments to describe its own file; the description is trusted,
the file is only validated to be an object.

## Declaring a configuration

`src/config.ts`:

```ts
export const CONFIG_NAME = 'builder'; // → config/builder.yaml, parameter named 'builder'
export const schema = z.strictObject({ tasks: z.array(/* … */) });
export const config = defineConfig(CONFIG_NAME, schema);
export type Config = z.infer<typeof schema>;
```

In the module, list it in `provides`:

```ts
provides = [config];
```

The base class subscribes the definition's `eventHandlers`, so the file is
loaded with no `ConfigLoadEvent` binding in `getEventHandlers()`, and the
generated `alliage-modules.d.ts` of an application reads the same list to
type `parameter('builder.tasks')` there
([the registries](/.agents/context/modules/dependency-injection.md#definitions-and-the-registries)).
A configuration that is loaded but not listed works at run time and is a
compile error by name in applications. Afterwards `serviceContainer.getParameter(config)`, or `parameter(config)`
and `parameter(config, (c) => c.tasks)` as a service dependency — all typed as
the schema's output, with no cast. The schema is a [Zod 4](https://zod.dev)
schema and both the definition and the `Config` type are inferred from it, so
the schema is the single source. A module that writes one declares `zod` in
its own `dependencies` (pnpm is strict, and the inferred types end up in the
published `.d.ts`).

`defineConfig(name, schema)` returns a `ConfigDefinition`: `kind: 'config'`,
the literal `name`, the `schema`, the `validator`, and `eventHandlers` holding the
binding of its own `ConfigLoadEvent` handler (`loadConfig(config)` returns such a
handler), so that something that knows nothing of `config-loader` can subscribe it. It is a
[`ParameterDefinition`](/.agents/context/modules/dependency-injection.md#typed-parameters)
of `@alliage/di`, which is why `parameter()` and `getParameter()` accept it.

**Inside a module, read a configuration by its definition, not by its name.**
`parameter('builder.tasks')` is typed from the
[parameter registry](/.agents/context/modules/dependency-injection.md#typed-parameters),
which a module's own build does not fill; a module must not add itself to it
with `declare module '@alliage/di'` either (the name would be declared twice,
and deriving the entry from the module's own definitions is a type cycle).
`CONFIG_NAME`, `schema` and `Config` stay exported: they are public API.

`loadConfig(name, validator)` still exists for a configuration without a
definition: `validators.zod(schema)` is the only built-in validator, and any
`(configPath, config) => config` function is accepted. Its parameter is then
untyped. The parameter that gets stored is
**what the schema returns**, not the parsed YAML:

- `z.object` silently drops the keys it does not list — do not use it for a
  configuration. Pick `z.strictObject` or `z.looseObject` on purpose.
- defaults and transforms of the schema are applied.

Also required, or installing the module leaves the application broken:

- a default file in `base-files/`, copied by the manifest's `copyFiles` to
  `config/<name>.yaml` — a declared configuration whose file is missing is an
  error (`Can't find the following configuration file`);
- `@alliage/config-loader` in the manifest's `dependencies`.

Schemas use `z.strictObject`: a typo in a key fails at startup instead of
being ignored. `z.looseObject` is for the configurations that are open by
design: `parameters`, `webserver`, `webserver-express`, and
`rest-api-openapi-specs`
([its schema](/.agents/context/web/rest-api.md#the-schema-of-the-base-specs)).
Validation errors are a `ConfigurationSchemaValidationError` naming the file,
with the Zod issues (`code`, `path`, `message`) in `errors`.

The same library validates what else modules declare: the builder's
[task parameters](/.agents/context/modules/builder.md#parameters) and the
[manifest and installation procedures](/.agents/context/modules/module-installer.md#installation-procedures).
The requests and responses of a REST API are validated against Zod schemas
too: the ones of its [contracts](/.agents/context/web/rest-api.md#contracts-and-actions).

Procedure: [add-config-option](/.agents/skills/add-config-option/SKILL.md).

## JSON Schemas for editors

Each module ships the JSON Schema of its configuration files, so that an
editor completes and checks `config/<name>.yaml` while it is written. The
schema is **generated from the definition**, never written: the Zod schema
stays the single source.

- `alliage-config-schemas`, a bin of `@alliage/config-loader`, ends the
  `build` script of every module that has a configuration. It imports the
  built entry point of the package (`main`), and writes
  `dist/schemas/<name>.json` for every exported `ConfigDefinition`. **A
  definition the entry point does not export gets no schema** — hence
  `export * from './config.js'`, and `mainConfig` / `openapiSpecsConfig` in
  `rest-api`. It lives in `dist/` so that `files`, `.gitignore`, `clean` and
  the Nx cache already cover it.
- The file references it on its first line, which the default file in
  `base-files/` carries:
  `# yaml-language-server: $schema=../node_modules/@alliage/<package>/dist/schemas/<name>.json`.
  That comment is what the YAML language server (VS Code, Neovim, …) and
  JetBrains IDEs read; the path is relative to `config/`. Both the path and
  the file name are public API once published.
- `toJSONSchema(schema)` (`src/json-schema.ts`) is draft-07, the dialect
  editors support best, and describes the **file**, not the parameter: the
  input of the schema (a key with a default is optional), and every value may
  also be an [environment variable placeholder](#environment-variables), since
  the file is written before they are injected. What Zod cannot express
  (transforms, custom checks) accepts anything; startup validation remains the
  reference.
- A configuration loaded with `loadConfig(name, validator)` has no definition,
  so no schema.

## The pipeline

On `InitEvent`, with an event before and after each step
(the `Config…Event` classes, all named `@configuration-loader/CONFIG_EVENTS/…` — the
[old package name](/.agents/context/project/monorepo-origin.md#what-explains-what)):

```text
PRE_LOAD                 the config directory can be changed
LOAD                     modules add { fileName, validator } — this is loadConfig()
for each file, in parallel:
  PRE_FILE_LOAD          the file path can be changed
  PRE_FILE_PARSE         the raw content can be changed
  POST_FILE_PARSE        the parsed object can be changed
  (env variables injected, then validated)
  POST_ENV_VARIABLE_INJECTION
  (stored as a parameter)
  POST_FILE_LOAD
POST_LOAD
```

Because files are loaded on `INIT`, a configuration is **not available in
`registerServices()`** (which runs on `PRE_INIT`). Depend on it lazily with
`parameter(config)`; do not read it while registering.

## Environment variables

A YAML **string value** of the form `$(NAME:type?default)` is replaced before
validation:

| Part | Meaning |
|---|---|
| `NAME` | the variable, `[A-Z0-9_]+` |
| `:type` | optional: `string` (default), `number`, `boolean`, `array` (comma-separated), `json` |
| `?default` | optional: used when the variable is not set |

`port: "$(PORT:number?8080)"`. The whole value must be the placeholder — it is
not interpolated inside a longer string. Booleans are false for empty, `false`
and `0`. A boolean variable that is **not set** and has no default stays
`undefined`, like a string: the schema then reports a required option as
missing, instead of a switch (a validation, HTTPS…) being silently turned off.

The builder has a different, unrelated substitution for task parameters (the
environment name): [builder](/.agents/context/modules/builder.md#parameters).

## Related

- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
