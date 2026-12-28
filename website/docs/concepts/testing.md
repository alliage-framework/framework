---
sidebar_position: 9
title: Testing
---

# Testing

> **The question this page answers:** how do you check that an Alliage application works, and why is it easy?

## Testing is a consequence, not a feature

Alliage has no testing module. Applications are easy to test because of decisions you have already met:

- services **receive** their dependencies, so a test can hand them anything;
- configuration arrives as **plain values**, so a test does not need files;
- the framework itself is **out of the way**: a class of your application is an ordinary class.

Two kinds of tests complement each other. They answer different questions.

| | Unit tests | Integration tests |
|---|---|---|
| **Question** | Does this class do its job? | Does the application work when everything is assembled? |
| **What runs** | One class, built by hand | The real application, in a separate process |
| **Speed** | Milliseconds | Seconds |
| **Catches** | Logic errors | Wiring errors: a missing service, an invalid configuration, a wrong path |
| **Command** | `yarn test:unit` | `yarn test:integration` |

## Unit tests

A unit test builds the class with `new`, gives it what its constructor asks for, and calls it. Here is the test of the process generated with your application:

```typescript title="src/processes/__tests__/main.test.ts"
import { describe, it, expect, vi } from "vitest";
import MainProcess from "../main";

describe("MainProcess", () => {
  const mainProcess = new MainProcess();

  it("should display a welcome message and return true", async () => {
    const writeSpy = vi.spyOn(process.stdout, "write");

    const res = await mainProcess.execute();

    expect(writeSpy).toHaveBeenCalledWith("Hello, Alliage!\n");
    expect(res).toBe(true);
  });
});
```

Nothing in it mentions Alliage: no container to start, no module to load, no decorator to work around. When the class has dependencies, the test supplies them:

```typescript
const messageFactory = new MessageFactory({ en: "Hello, {name}!" }, "en");
const mainProcess = new MainProcess(messageFactory);
```

It can be the real class with test values, as above, or a fake when the real one is slow or talks to the outside world. Either way, the class under test cannot tell the difference: that is what [dependency injection](./services.md) buys you.

By convention, tests live in a `__tests__` folder next to the code they cover, and `config/services.yaml` excludes those folders from service discovery.

## Integration tests

Unit tests cannot tell you that `config/services.yaml` forgot a folder, that a parameter is misspelled, or that a module is missing. Only running the application can.

This is what `@alliage/sandbox` does. It is not a module but a test helper: it copies your application into a temporary folder and runs real `alliage-scripts` commands in it, as a separate process.

```typescript title="integration-tests/main-scenario/index.test.ts"
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Sandbox } from "@alliage/sandbox";

describe("Main scenario", () => {
  const sandbox = new Sandbox({ scenarioPath: __dirname });

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  it("should say hello", async () => {
    const dataSpy = vi.fn();
    const { process: mainProcess, waitCompletion } = sandbox.run(["main"]);

    mainProcess.stdout?.on("data", dataSpy);
    await waitCompletion();

    expect(dataSpy).toHaveBeenCalledWith("Hello, Alliage!\n");
  });
});
```

`sandbox.run(["main"])` is `alliage-scripts run main`: the kernel, the modules, the configuration files and your process, exactly as a user would start them. The test looks at what a user would see: the output and the exit code.

### A scenario

The folder containing the test is a **scenario**. Next to the test, a small file says what the sandbox is made of:

```json title="integration-tests/main-scenario/alliage-sandbox-config.json"
{
  "copyFiles": [
    "<projectRoot>/dist",
    "<projectRoot>/config",
    "<projectRoot>/alliage-modules.json",
    "<projectRoot>/package.json"
  ]
}
```

The scenario copies `dist/`: integration tests exercise the **built** application, the one production runs. Remember to build before running them:

```bash
yarn alliage:build
yarn test:integration
```

Because a scenario chooses its files, it can also replace some of them, for example a `config/` folder pointing to a fake external service.

### Testing a web application

For applications that serve HTTP, `@alliage/webserver-sandbox` adds what is missing: it starts the web process on a free port, waits until the server is ready and gives you an HTTP client.

```typescript
const sandbox = new Sandbox({ scenarioPath: __dirname });
const webserverSandbox = new WebserverSandbox(sandbox);

beforeAll(async () => {
  await sandbox.init();
  await webserverSandbox.start();
});

afterAll(async () => {
  await webserverSandbox.stop();
  await sandbox.clear();
});

it("should answer", async () => {
  const res = await webserverSandbox.getClient().get("/");

  expect(res.status).toBe(200);
});
```

The requests are real HTTP requests to a real server.

:::tip[Requests checked by the compiler]

When the application declares its endpoints as [contracts](./web.md#rest-apis-contracts), the sandbox can be typed with them: `new WebserverSandbox<RoutesOf<typeof contracts>>(sandbox)`. Its `request()` method then only accepts the routes the contracts declare, with the parameters, the query and the body they accept, and knows the type of the response:

```typescript
const res = await webserverSandbox.request("GET /api/hello/:name", {
  params: { name: "Jean" },
  query: { lang: "fr" },
});
```

The [README of `@alliage/rest-api`](https://github.com/alliage-framework/framework/tree/beta/packages/rest-api#testing-typed-requests-with-the-sandbox) shows the whole test.

:::

## How much of each?

A rule of thumb that fits the way Alliage applications are structured:

- **Unit test the logic.** Every service that makes a decision deserves tests of its branches. They are cheap to write and to run.
- **Integration test the journeys.** One scenario per thing a user can do (a command, an endpoint), covering the nominal case and the main failure. This is what tells you the pieces fit.

## What to remember

- Classes are tested with **`new`** and hand-made dependencies: no framework is involved.
- **`@alliage/sandbox`** runs the **real, built application** in a separate process; tests assert on its output and exit code.
- **`@alliage/webserver-sandbox`** does the same over HTTP.
- Unit tests catch logic errors, integration tests catch wiring errors. You need both.

**Practise it:** [Unit testing](../tutorial/unit-testing.md) and [Integration testing](../tutorial/integration-testing.md) in the CLI tutorial, [Integration testing](../tutorial-rest-api/integration-tests.md) in the REST API tutorial.

Next: the modules that turn an application into a web server.
