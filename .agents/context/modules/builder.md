---
name: modules-builder
description: 'What alliage-scripts build does: config/builder.yaml tasks, the task contract, the built-in shell and config tasks, parameter validation and the {ENV} placeholder.'
---

# Builder

`packages/builder` handles `BuildEvent`: it runs, in order, the tasks
listed in `config/builder.yaml`. It is limited to the `development`
environment — production runs what was built.

```yaml
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: './tsconfig.json'
  - name: shell
    description: Copy assets
    params:
      cmd: 'cp -r assets dist/{ENV}'
```

## Tasks

A task is a service extending `AbstractTask`:

```ts
export class ShellTask extends AbstractTask<typeof schema> {
  getName() { return 'shell'; }
  getParamsSchema() { return schema; }           // Zod schema of `params`
  async run(params: z.infer<typeof schema>) { /* … */ }
}
```

Tasks are found with `getAllInstancesOf(AbstractTask)` and matched to the
config by `getName()`. For each configured task: the params are validated
against the task's schema (`TaskParamsValidationError`), `BEFORE_TASK` is
emitted (writable: params and description), `run()` is awaited between two
`info` logs (`Task starting`, then `Task done` with its duration), `AFTER_TASK`
is emitted. An unknown
name is an `UnknownTaskError` listing the available ones. `BEFORE_ALL_TASKS`
(writable config) and `AFTER_ALL_TASKS` surround the whole build.

Tasks run sequentially and a failing one stops the build.

Built-in:

- `shell` (`params.cmd`), which also emits `BEFORE_RUN`, `SUCCESS` and
  `ERROR` events (`ShellTaskBeforeRunEvent`, `ShellTaskSuccessEvent`, `ShellTaskErrorEvent`);
- `config` (no parameter, `params: {}`), which writes the
  [compiled version](/.agents/context/modules/configuration.md#the-compiled-version)
  of the configuration files. It only calls `compile()` of the
  `ConfigCompiler` service of `config-loader`: what is compiled, and where
  to, is decided there, so that the build writes where the application reads
  — a directory given to the task would be a second place to keep in step.
  Nothing lists it by default: the default `config/builder.yaml` stays
  `tasks: []`, and an application adds the task to get compiled files.

Other modules contribute tasks by registering a service: `typescript`
([typescript](/.agents/context/modules/typescript.md)), and `services`, the
task of `service-loader` that writes the
[compiled list](/.agents/context/modules/service-loading.md#the-compiled-list)
of its services. The builder does not know either: **a task belongs to the
module whose work it does**, and the builder depends on none of them — it has
the `config` task only because `config-loader` is already below it.

## Parameters

- Validation uses the task's Zod schema; `TaskParamsValidationError.errors`
  are Zod issues (`code`, `path`, `message`). It only checks: the task
  receives the params of the file, not the output of the schema, so defaults
  and transforms declared there have no effect. A task without
  `getParamsSchema()` accepts anything.
- `{ENV}` anywhere in a string parameter, at any depth, is replaced by the
  current environment before the task runs. This is specific to the builder
  and unrelated to the `$(VAR)` placeholders of
  [configuration files](/.agents/context/modules/configuration.md#environment-variables)
  — both apply to `builder.yaml`, at different times.

The build writes nothing on stdout itself: the tasks are told through the
[logger](/.agents/context/modules/logging.md), under the `builder` scope, with
the task's name and the description from the application's config. It used to
print `Running task: <description>...`. A task that fails is not logged by the
builder: its error ends the build and is told once, by the error handler.
`ShellTask` does not log, so that its constructor keeps taking the event
manager only (the TypeScript task builds one with `new`).

## Related

- [modules/typescript.md](/.agents/context/modules/typescript.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
