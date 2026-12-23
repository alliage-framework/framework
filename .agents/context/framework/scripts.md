---
name: framework-scripts
description: 'alliage-scripts: the three scripts, how modules are imported (resolved from the project root), and the Arguments / CommandBuilder / ArgumentsParser helpers every module uses for its CLI.'
---

# Scripts and the CLI helpers

## alliage-scripts

`packages/framework/src/scripts/index.ts`, published as the `alliage-scripts`
binary: `alliage-scripts <install|build|run> [--env=production] […]`. Each
script is an `AbstractScript` (`core/script/index.ts`) that builds a
[kernel](/.agents/context/framework/kernel.md) from `./alliage-modules.json`
and triggers its event. `InstallScript`, `BuildScript` and `RunScript` are
exported: the module installer instantiates `InstallScript` itself to install
a module's dependencies.

The file only runs `execute()` when it is the entry point
(`import.meta.url` compared with the real path of `process.argv[1]`), so
importing `@alliage/framework` never starts a script.

## How modules are imported

For each entry of `alliage-modules.json`:

- a `module` starting with `./`, `../` or `/` is resolved against the current
  directory;
- anything else is a package name, **resolved from the project root**
  (`createRequire(<cwd>/package.json).resolve(name)`), then imported by file
  URL. If that resolution fails, the name is imported as is.

Resolving from the project matters: a plain `import(name)` resolves from the
framework's own location, which only finds the application's modules when the
package manager happens to install everything flat. With a symlinked framework
(this workspace) or a strict layout it does not. The module's **default
export** is the module class.

## Parsing arguments

Modules never read `process.argv`. The script parses the top level (`script`,
`--env`) into an `Arguments` object; each module parses what is left with its
own `CommandBuilder`:

```ts
const parsed = await ArgumentsParser.parse(
  CommandBuilder.create()
    .setDescription('Runs a process')
    .addArgument('process', { describe: 'The process to run', type: 'string' }),
  event.getArguments(),
);
parsed.get('process');
```

`Arguments` is a chain: each `parse` returns a child holding what it parsed
(`get()`), what it did not consume (`getRemainingArgs()`, which the next
parser reads) and a link to the previous level (`getParent()`). That is how
`alliage-scripts run web 8080 --env=development` is parsed by three parties in
turn — the script (`run`, `--env`), the process manager (`web`) and the web
process (`8080`). `ArgumentsParser.parse(…, { exitOnFailure: false })` throws
an `ArgumentParserValidationError` carrying the help text instead of exiting.

These helpers wrap `yargs`; modules use them instead of depending on `yargs`.

## Related

- [framework/kernel.md](/.agents/context/framework/kernel.md)
- [modules/processes.md](/.agents/context/modules/processes.md)
- [modules/module-installer.md](/.agents/context/modules/module-installer.md)
