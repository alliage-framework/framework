---
name: modules-configuration
description: 'How a module declares, validates and reads its YAML configuration; the load pipeline and its events; environment variable placeholders; parameters.yaml.'
---

# Configuration

`packages/config-loader` loads `config/<name>.yaml` files of the application,
validates them and stores each as a service container **parameter** named
`<name>`. `packages/parameters-loader` is the smallest use of it:
`config/parameters.yaml`, free-form, for the application's own values.

## Declaring a configuration

`src/config.ts`:

```ts
export const CONFIG_NAME = 'builder'; // → config/builder.yaml, parameter('builder')
export const schema = z.strictObject({ tasks: z.array(/* … */) });
export type Config = z.infer<typeof schema>;

// Ties the parameter name to the type the schema produces
declare module '@alliage/di' {
  interface ParameterRegistry {
    [CONFIG_NAME]: Config;
  }
}
```

In the module:

```ts
[CONFIG_EVENTS.LOAD]: loadConfig(CONFIG_NAME, validators.zod(schema)),
```

and afterwards `serviceContainer.getParameter(CONFIG_NAME)`, or
`parameter(CONFIG_NAME)` as a service dependency. The schema is a
[Zod 4](https://zod.dev) schema and the `Config` type is inferred from it, so
the schema is the single source.

The `declare module` block is what makes the parameter typed: it adds the
configuration to the
[parameter registry](/.agents/context/modules/dependency-injection.md#typed-parameters)
of `@alliage/di`, so `parameter('builder.tasks')` and `getParameter` are typed
from the schema, with no cast, and a path that does not exist in a strict
schema does not compile. TypeScript cannot derive that link from the
`loadConfig` call itself, hence the declaration; `loadConfig` closes the loop
by requiring a validator that returns the declared type, so the two cannot
drift apart. A name that is not declared still loads, typed `any`. The block
sits in `config.ts`, which the module's `index.ts` re-exports, so an
application gets it by importing anything from the module. `@alliage/di` must
then be a peer dependency of the module. A module that writes one declares `zod` in
its own `dependencies` (pnpm is strict, and the inferred types end up in the
published `.d.ts`).

`validators.zod` is the only built-in validator; `loadConfig` also accepts any
`(configPath, config) => config` function. The parameter that gets stored is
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
`rest-api-openapi-specs`, whose schema is
[generated](/.agents/context/web/rest-api.md#the-generated-openapi-schema).
Validation errors are a `ConfigurationSchemaValidationError` naming the file,
with the Zod issues (`code`, `path`, `message`) in `errors`.

The same library validates what else modules declare: the builder's
[task parameters](/.agents/context/modules/builder.md#parameters) and the
[manifest and installation procedures](/.agents/context/modules/module-installer.md#installation-procedures).
Ajv is only left in `rest-api`, for requests and responses, whose JSON schemas
are generated from TypeScript types.

Procedure: [add-config-option](/.agents/skills/add-config-option/SKILL.md).

## The pipeline

On `INIT_EVENTS.INIT`, with an event before and after each step
(`CONFIG_EVENTS`, all named `@configuration-loader/CONFIG_EVENTS/…` — the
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
`parameter(CONFIG_NAME)`; do not read it while registering.

## Environment variables

A YAML **string value** of the form `$(NAME:type?default)` is replaced before
validation:

| Part | Meaning |
|---|---|
| `NAME` | the variable, `[A-Z0-9_]+` |
| `:type` | optional: `string` (default), `number`, `boolean`, `array` (comma-separated), `json` |
| `?default` | optional: used when the variable is not set |

`port: "$(PORT:number?8080)"`. The whole value must be the placeholder — it is
not interpolated inside a longer string. Booleans are false for unset, empty,
`false` and `0`.

The builder has a different, unrelated substitution for task parameters (the
environment name): [builder](/.agents/context/modules/builder.md#parameters).

## Related

- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
