---
name: add-config-option
description: Add or change a configuration option of a module — Zod schema, default file in base-files, use in the module, templates, integration scenarios, README and tutorials.
when-to-use:
  - A module needs a new key in its config/<name>.yaml
  - Giving a module its first configuration file
  - Renaming, retyping or removing an existing option
when-not-to-use:
  - A value the application itself needs — that is config/parameters.yaml, no code change
  - Behaviour another module should customise — prefer a writable event, see add-module-event
---

# Add a configuration option

Read first: [configuration](/.agents/context/modules/configuration.md).

An option is public API: once published, applications have it in their
`config/` directory.

## Steps

1. **Schema.** Edit the Zod `schema` in the module's `src/config.ts`. Keep
   `z.strictObject` (never a plain `z.object`, which drops unknown keys
   silently). A **new option must be optional** (`.optional()`) with a default
   applied in code — existing applications have a config file without it, and
   a required key would stop them from starting. The `Config` type follows
   from the schema.
2. **Default file.** Add the key to `base-files/config.yaml` (or the named
   file), with a comment when the meaning is not obvious. Commented-out
   examples are fine for optional keys. The JSON Schema editors use follows
   from the Zod schema at the next build
   ([how](/.agents/context/modules/configuration.md#json-schemas-for-editors)).
3. **First configuration of a module?** Also: `CONFIG_NAME`, the schema and
   `export const config = defineConfig(CONFIG_NAME, schema)` in
   `src/config.ts`
   ([why a definition](/.agents/context/modules/configuration.md#declaring-a-configuration));
   `config` in the module's `provides` (it loads the file and types the
   parameter name in applications);
   `base-files` in the `files` of `package.json`; a `copyFiles` entry and
   `@alliage/config-loader` in the `alliageManifest`;
   `@alliage/config-loader` as peer and dev dependency; `zod` as a dependency.
   For the editors: `&& alliage-config-schemas` at the end of the `build`
   script, the definition exported from the entry point
   (`export * from './config.js'`), and
   `# yaml-language-server: $schema=../node_modules/@alliage/<package>/dist/schemas/<name>.json`
   as the first line of the default file.
4. **Use it.** Read it with `serviceContainer.getParameter(config)` in a
   handler, or inject `parameter(config)` or
   `parameter(config, (c) => c.someOption)` into a service; all are typed from
   the schema. Not by name (`parameter('name.someOption')`) inside a module,
   and not in `registerServices()`: the files are loaded later
   ([pipeline](/.agents/context/modules/configuration.md#the-pipeline)).
5. **Everywhere a config file of this module already exists** — they are
   copies, not references:

   ```bash
   grep -rl "" --include="<name>.yaml" dists integration-tests packages/*/integration-tests
   ```

   Update the templates in `dists/*/config/` and the scenarios' `config/`
   directories when the new key should be set there, and always when an
   option is renamed or removed. The copies in `dists/` keep the
   `# yaml-language-server` line of the default file.
6. **Renaming or removing** is a breaking change: say so in the commit
   (`feat!:` / `BREAKING CHANGE:`), and update every copy from step 5.
7. **Tests.** Unit: the module honours the option, including its default
   when the key is absent. Schema: `src/__tests__/config.test.ts` (in
   `rest-api`, `src/config/__tests__/`) — the new key is accepted, a wrong
   type and a typo are rejected. The integration scenarios are what loads
   real files through the schemas: a case of the module's suite sets the
   option in the file of its application (`withFile()`) and asserts on what
   it changes
   ([why](/.agents/context/project/testing.md#every-change-is-covered-end-to-end)).
8. **User documentation.** The configuration section of the package README;
   the website concept pages and tutorials that show this file
   (`grep -rn "<name>.yaml" website/docs`).
9. **Docs.** The module's leaf if it describes the configuration, then
   [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm nx build @alliage/<module>
pnpm --filter @alliage/<module> test:unit
pnpm test:integration
pnpm build && pnpm test:dists      # when a template's config changed
pnpm lint && pnpm docs:check
```
