---
name: sandbox-sandbox
description: 'How @alliage/sandbox runs a real application for a test: the scenario and its config file, the linked node_modules, generated alliage-modules.json, how alliage-scripts is located, and the traps.'
---

# Sandbox

`packages/sandbox` — a published test helper (not a module): it assembles a
throwaway application from a **scenario** and runs `alliage-scripts` in it as
a child process. All four integration suites and the templates' own tests use
it. Public API: `packages/sandbox/README.md`.

```ts
const sandbox = new Sandbox({ scenarioPath: __dirname });
await sandbox.init();
const { process: child, waitCompletion } = sandbox.run(['main', '--env=development']);
await waitCompletion();
await sandbox.clear();
```

## A scenario

A directory with the test, the application's files, and
`alliage-sandbox-config.json`:

```json
{
  "command": "tsx",
  "copyFiles": ["<scenarioRoot>/src", "<scenarioRoot>/config", "<scenarioRoot>/package.json"],
  "linkModules": { "@alliage/rest-api": "<projectRoot>" },
  "alliageModules": ["@alliage/module-installer", "@alliage/lifecycle", "@alliage/di"]
}
```

| Key | Effect |
|---|---|
| `command` | what runs the script, `node` by default; `tsx` to run TypeScript sources |
| `copyFiles` | copied to the root of the sandbox, by base name |
| `linkModules` | symlinks created in `node_modules` (skipped when the name already exists) |
| `alliageModules` | modules written to the sandbox's `alliage-modules.json` from their manifests |

`<scenarioRoot>` is the scenario directory, `<projectRoot>` the `projectPath`
option, which defaults to the **current directory**.

The entries written for `alliageModules` hold `module` and `deps` only: **no
`envs`**, so a module limited to `development` by its manifest is loaded in
every environment of a sandbox. They are merged into an `alliage-modules.json`
that `copyFiles` brought, if any. That file is the way to give a scenario what
`alliageModules` cannot express: a module of the application registered by
its path (`"module": "./src/modules/AppModule.ts"`), or an entry with `envs`.
`integration-tests/core/application-scenario` does both.

## What init() does

1. creates `<sandboxPath>/<random>/` — `./.alliage-sandboxes/` by default,
   relative to the current directory;
2. symlinks `<projectPath>/node_modules` as the sandbox's `node_modules`;
3. copies `copyFiles`, creates the `linkModules` symlinks;
4. writes `alliage-modules.json` from the manifests of `alliageModules`.

`install`, `build` and `run` then execute
`<command> <alliage-scripts> <script> <args…>` with the sandbox as working
directory, and return the child process and a `waitCompletion()` promise.

## Traps

- **The sandbox shares the project's real `node_modules`.** `linkModules`
  therefore creates symlinks *inside the project's* `node_modules`; `clear()`
  removes the ones it created. A test that dies before `clear()` leaves them.
- **Everything depends on the current directory** (`projectPath`,
  `sandboxPath`). Each suite must be run from its own package directory, which
  is what its `test:integration` script does.
- **The modules must be reachable from that `node_modules`.** With pnpm that
  means declared as (dev) dependencies of the package the tests run from.
- **`alliageModules` is not the same as installing.** It writes the entries
  directly, without hashes and without running installation procedures —
  config files must be in `copyFiles`. Call `sandbox.install([...])` to test a
  real installation.
- **How the script is found:** the sandbox reads `bin["alliage-scripts"]` from
  `node_modules/@alliage/framework/package.json` and runs that file; it falls
  back to `node_modules/.bin/alliage-scripts`. The fallback alone is not
  enough: pnpm puts shell wrappers in `.bin`, which `node` or `tsx` cannot
  execute.
- `command: "tsx"` needs `tsx` on the `PATH`
  ([integration tests](/.agents/context/project/testing.md#integration-tests)).
- `waitCompletion()` resolves on exit, close or error and never rejects:
  assert on the output or the exit code, not on the promise.

## Related

- [sandbox/webserver-sandbox.md](/.agents/context/sandbox/webserver-sandbox.md)
- [project/testing.md](/.agents/context/project/testing.md)
- [modules/module-installer.md](/.agents/context/modules/module-installer.md)
