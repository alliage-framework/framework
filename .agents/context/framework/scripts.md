---
name: framework-scripts
description: 'alliage-scripts: the three scripts, which modules are imported (those of the environment) and how (resolved from the project root), and the Arguments / CommandBuilder / ArgumentsParser helpers every module uses for its CLI.'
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

**The command of the package is `bin/alliage-scripts.js`**, three lines that
import the compiled script and call `execute()` — as `config-loader` has
`bin/config-schemas.js`. A package manager links the commands of a package
when it installs it: pointed at `dist/scripts/index.js`, which does not exist
before the first build, the command made pnpm warn once for each of the
thirty workspace packages that depend on the framework (`Failed to create
bin … ENOENT`), at every fresh install and so in every CI run, and left
them without the command until the next install. A file that is committed
is always there. Whatever locates the command reads `bin` in the manifest
(the [sandbox](/.agents/context/sandbox/sandbox.md)) or `process.argv[1]`
(`--use-typescript`), so nothing else had to change; running
`dist/scripts/index.js` directly still works.

## How modules are imported

Only the entries of `alliage-modules.json` the
[kernel](/.agents/context/framework/kernel.md#ordering-and-environments) will
instantiate are imported: those whose `envs` is empty or contains the
environment, and the `deps` of those, transitively, whatever their own `envs`.
The rest is not imported, so that an application starts when the modules
limited to another environment are not installed — the `development`-only ones
after a production install (`npm ci --omit=dev`, `yarn install --production`).
The environment reaches `AbstractScript` through `execute(args, env)`, which
passes it to `init(env)`; without one (a subclass calling `init()` itself)
every entry is imported.

For each imported entry:

- a `module` starting with `./`, `../` or `/` is resolved against the current
  directory, then **to a file, the way `require` does** (`resolveLocalModule`):
  the file itself, with an extension when the path has none, the `main` of the
  `package.json` of a directory, or its index. Node.js imports neither a
  directory nor a path without its extension, and a directory is what the
  module installer registers for a module installed by its path. `tsx`
  resolves both by itself, so only an application run by Node.js showed it;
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

An argument (`addArgument`) is **required unless it has a `default`**, even
a falsy one: `alliage-scripts install` has an optional module name with
`default: ''`. An option is always optional.

These helpers wrap `yargs`; modules use them instead of depending on `yargs`.

## Related

- [framework/kernel.md](/.agents/context/framework/kernel.md)
- [modules/processes.md](/.agents/context/modules/processes.md)
- [modules/module-installer.md](/.agents/context/modules/module-installer.md)
