---
name: modules-configuration
description: 'How a module declares, validates and reads its YAML configuration; the load pipeline and its events; environment variable placeholders; parameters.yaml.'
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
loaded with no `CONFIG_EVENTS.LOAD` line in `getEventHandlers()`, and the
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
the literal `name`, the `validator`, and `eventHandlers` holding its own
`CONFIG_EVENTS.LOAD` handler (what `loadConfig(config)` returns), so that
something that knows nothing of `config-loader` can subscribe it. It is a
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
`rest-api-openapi-specs`, whose schema is
[generated](/.agents/context/web/rest-api.md#the-generated-openapi-schema).
Validation errors are a `ConfigurationSchemaValidationError` naming the file,
with the Zod issues (`code`, `path`, `message`) in `errors`.

The same library validates what else modules declare: the builder's
[task parameters](/.agents/context/modules/builder.md#parameters) and the
[manifest and installation procedures](/.agents/context/modules/module-installer.md#installation-procedures).
The requests and responses of a REST API are validated against Zod schemas
too: the ones of its [contracts](/.agents/context/web/rest-api.md#contracts-and-actions).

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
not interpolated inside a longer string. Booleans are false for unset, empty,
`false` and `0`.

The builder has a different, unrelated substitution for task parameters (the
environment name): [builder](/.agents/context/modules/builder.md#parameters).

## Related

- [modules/module-anatomy.md](/.agents/context/modules/module-anatomy.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
