---
name: add-integration-test
description: Add an integration scenario that runs a real Alliage application with the sandbox — scenario directory, sandbox config, dependencies of the suite, assertions on output or HTTP.
when-to-use:
  - Behaviour that only shows in a running application (install, build, run, HTTP round trip)
  - A bug that unit tests with mocked containers could not catch
  - A new module that needs an end-to-end check
when-not-to-use:
  - Logic testable by calling a function or a handler — write a unit test next to the code
  - Checking that the templates still work — that is pnpm test:dists, see update-templates
---

# Add an integration test

Read first: [sandbox](/.agents/context/sandbox/sandbox.md),
[testing](/.agents/context/project/testing.md#integration-tests), and
[webserver sandbox](/.agents/context/sandbox/webserver-sandbox.md) for HTTP.

## Steps

1. **Pick the suite.**

   | The test is about | Suite |
   |---|---|
   | installing modules | `integration-tests/core`, `main-scenario` |
   | the framework or core modules at run or build time | `integration-tests/core`, `application-scenario` |
   | `webserver` / `webserver-express` | `integration-tests/web` |
   | a module acting on the requests of the web server (`guard`, `throttler`, `response-cache`) | `integration-tests/web`, `request-modules-scenario` |
   | `rest-api` | `integration-tests/rest-api` |
   | `typescript`, `cache`, `queue` or a queue adapter alone | the package's own `integration-tests/` |
   | another single package | create `packages/<name>/integration-tests/`, copying the layout and `vitest.config.ts` of `packages/typescript/integration-tests`, and add a `test:integration` script to the package |

2. **Extend a scenario or add one.** Prefer adding a case to an existing
   scenario — a new one is another application to keep working. A test that
   needs another configuration, or a file that breaks the application, writes
   it in the sandbox for its own duration with `withFile()`. A new scenario
   is a sibling directory containing `index.test.ts`,
   `alliage-sandbox-config.json`, `src/`, `config/` and a minimal
   `package.json` with `"type": "module"`.
3. **`alliage-sandbox-config.json`.**
   - `"command": "tsx"` when the scenario's sources are TypeScript run as is;
   - `copyFiles` for `src`, `config` and `package.json`
     (`<scenarioRoot>/…`);
   - `alliageModules`: the modules the application loads **without**
     installing them; their config files must then be in the scenario's
     `config/`. Almost every module needs `@alliage/logger`: list it, with a
     `config/logger.yaml` holding `level: "$(LOG_LEVEL?silent)"` so that the
     output only has logs when a test asks for them
     ([logging](/.agents/context/modules/logging.md#tests));
   - `linkModules` only for an in-package suite linking the package itself
     (`"@alliage/<name>": "<projectRoot>"`);
   - for a module of the application itself, or one limited to some
     environments, an `alliage-modules.json` in the scenario, listed in
     `copyFiles`
     ([why](/.agents/context/sandbox/sandbox.md#a-scenario)).
4. **Dependencies.** Every module the scenario loads or imports must be a
   `devDependency` (`workspace:^`) of the suite's `package.json` — the package
   itself for an in-package suite — plus any third-party library the scenario
   imports. Run `pnpm install`.
5. **Write the test.**

   ```ts
   import { execute } from '../../helpers.js'; // integration-tests/helpers.ts

   const sandbox = new Sandbox({ scenarioPath: __dirname });
   beforeAll(() => sandbox.init());
   afterAll(() => sandbox.clear());

   it('runs the process', async () => {
     const { stdout, exitCode } = await execute(sandbox, 'run', ['main', '--env=development']);
     expect(stdout).toEqual('Hello\n');
     expect(exitCode).toBe(0);
   });
   ```

   - `execute()` never rejects: assert on output, files or exit code. Use
     `sandbox.run()` directly only for a process the test must talk to while
     it runs; then wait for its `close` event, and send signals to the pid
     the application writes
     ([traps](/.agents/context/project/testing.md#integration-tests)).
   - To assert on an order or on events, make the scenario write it: a
     `trace()` helper (`src/trace.ts`, as in
     `integration-tests/core/application-scenario`) called by a listener, and
     `traces()` to read the lines
     ([how](/.agents/context/project/testing.md#integration-tests)).
   - A defect the scenario runs into is fixed or listed, never pinned by an
     assertion
     ([why](/.agents/context/project/testing.md#what-they-deliberately-do-not-assert)).
   - Always `clear()` in `afterAll`, or links stay in `node_modules`.
   - Output assertions must not depend on colors or on the machine (paths,
     loopback address form, ports — let `WebserverSandbox` pick the port).
   - For HTTP: `WebserverSandbox`; on a start timeout, log the error's
     `stdout` and `stderr`.
6. **Docs.** If the scenario documents a behaviour no leaf mentions, add it
   to the module's leaf; update the suite table in
   [testing](/.agents/context/project/testing.md#integration-tests) for a new
   suite. Then [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm nx test:integration <suite-or-package>   # builds what is needed first
pnpm test:integration                         # all suites, as CI does
pnpm lint && pnpm docs:check
```

Run through pnpm or Nx only: a bare `vitest` does not have `tsx` on its `PATH`.
The Nx project names of the three root suites are `integration-tests-core`,
`integration-tests-web` and `integration-tests-rest-api`.
