---
name: modules-builder
description: 'What alliage-scripts build does: config/builder.yaml tasks, the task contract, the built-in shell task, parameter validation and the {ENV} placeholder.'
---

# Builder

`packages/builder` handles `BUILD_EVENTS.BUILD`: it runs, in order, the tasks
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
emitted (writable: params and description), `Running task: <description>...`
is written to stdout, `run()` is awaited, `AFTER_TASK` is emitted. An unknown
name is an `UnknownTaskError` listing the available ones. `BEFORE_ALL_TASKS`
(writable config) and `AFTER_ALL_TASKS` surround the whole build.

Tasks run sequentially and a failing one stops the build.

Built-in: `shell` (`params.cmd`), which also emits `BEFORE_RUN`, `SUCCESS` and
`ERROR` events. Other modules contribute tasks by registering a service:
`typescript` ([typescript](/.agents/context/modules/typescript.md)) and
`rest-generate-schema` ([rest-api](/.agents/context/web/rest-api.md)).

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

The line `Running task: …` is asserted by the integration suites and parsed
by nothing else; the description comes from the application's config.

## Related

- [modules/typescript.md](/.agents/context/modules/typescript.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
