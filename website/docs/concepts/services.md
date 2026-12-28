---
sidebar_position: 4
title: Services and dependency injection
---

# Services and dependency injection

> **The question this page answers:** how do the objects of an application get created and connected to each other?

## The problem

Take a class that greets people, and another one that uses it:

```typescript
class MainProcess {
  private messageFactory = new MessageFactory(new Translations("fr"));
}
```

`MainProcess` now decides which `MessageFactory` it uses, how to build it, and what *it* needs in turn. Replacing any of them, for a test or for another language, means editing `MainProcess`.

**Dependency injection** turns this around. A class no longer builds what it needs, it *receives* it:

```typescript
class MainProcess {
  constructor(private readonly messageFactory: MessageFactory) {}
}
```

Someone still has to call `new MainProcess(…)` with the right argument. That someone is the **service container**.

## Services and the container

A **service** is an object that the application needs only one of, and that other objects use: a message factory, an HTTP client, a process, a controller.

The **service container**, brought by the `@alliage/di` module, is a registry of recipes. For each service it knows a name, a class, and the list of what its constructor needs. When a service is requested, the container builds its dependencies first, then the service, and keeps it.

Two properties are worth remembering:

- **Services are singletons.** A service is built once, and everyone gets the same instance.
- **Services are lazy.** A service is built the first time it is needed. A service nobody asks for costs nothing.

## Declaring a service

In an application, you declare a service by decorating a class:

```typescript title="src/services/message-factory.ts"
import { Service } from "@alliage/service-loader";

@Service("message_factory")
export default class MessageFactory {
  createHelloMessage(name: string) {
    return `Hello, ${name}!`;
  }
}
```

`@Service` takes the name of the service, then the list of its dependencies when it has some:

```typescript title="src/processes/main.ts"
import { instanceOf } from "@alliage/di";
import { AbstractProcess } from "@alliage/process-manager";
import { Service } from "@alliage/service-loader";

import MessageFactory from "../services/message-factory.js";

@Service("main_process", [instanceOf(MessageFactory)])
export default class MainProcess extends AbstractProcess {
  constructor(private readonly messageFactory: MessageFactory) {
    super();
  }

  getName() {
    return "main";
  }

  async execute() {
    process.stdout.write(`${this.messageFactory.createHelloMessage("Alliage")}\n`);
    return true;
  }
}
```

The list reads like the constructor: one entry per parameter, in the same order. TypeScript checks it for you. A missing dependency, a wrong order or a wrong type is a compile error, not a surprise at run time.

### How the classes are found

The decorator only attaches the recipe to the class. Something must still *look at* the class: that is the job of `@alliage/service-loader`, driven by `config/services.yaml`:

```yaml title="config/services.yaml"
basePath: "$(ALLIAGE_TS_SERVICES_BASEPATH?dist)"
paths:
  - "services/**/*"
  - "processes/**/*"
exclude:
  - "**/__tests__/**/*"
```

During the [initialization](./lifecycle.md#the-initialization-step-by-step), the module imports every file matching `paths` and registers the default export of those that carry a `@Service`. A new folder of services (say `src/controllers`) needs a new line here; this is the usual cause of a service "that does not exist".

:::caution
Every matching file is imported, so it is executed. Keep scripts and test files out of these folders, or list them in `exclude`.
:::

## The five kinds of dependencies

All of them come from `@alliage/di`.

| You write | The constructor receives |
|---|---|
| `instanceOf(MessageFactory)` | The service that is an instance of this class |
| `allInstancesOf(AbstractFormatter)` | An array of **all** the services that are instances of this class |
| `service("event_manager")` | The service registered under this name |
| `parameter("parameters.greeting")` | A configuration value ([next page](./configuration.md)) |
| `derived(instanceOf(MessageFactory), (factory) => factory.createHelloMessage("you"))` | What the function returns from another dependency, computed for this service only |

Which one to use?

- For **your own services**, use `instanceOf`. The class is the reference, and renaming it is safe. `service("main_process")` works as well: the names of your services are checked and autocompleted too, from `src/alliage-services.d.ts`, a file the service loader writes each time the application starts in development. Commit it like `alliage-modules.d.ts`.
- For a **service provided by a module**, `instanceOf(EventManager)` and `service("event_manager")` both work. The service names of the modules you installed are checked and autocompleted, thanks to the generated `alliage-modules.d.ts`.
- `derived` is for the rare case where a shared service must give each service something of its own. The four others inject what every service shares.
- `allInstancesOf` deserves its own section.

## "All the services of this kind"

`allInstancesOf` is the most important idea of this page, because it is how Alliage is extended without configuration.

Imagine that messages can be decorated by any number of formatters:

```typescript title="src/services/message-factory.ts"
@Service("message_factory", [allInstancesOf(AbstractFormatter)])
export default class MessageFactory {
  constructor(private readonly formatters: AbstractFormatter[]) {}
}
```

To add a formatter, you write a class that extends `AbstractFormatter` and mark it with `@Service`. You do not touch `MessageFactory`, and there is no list to keep up to date.

The modules work exactly like this:

| A service that extends… | …is picked up by | …and becomes |
|---|---|---|
| `AbstractProcess` | `@alliage/process-manager` | a process you can run |
| `AbstractEventsListener` | `@alliage/events-listener-loader` | an event listener |
| `AbstractTask` | `@alliage/builder` | a build task |
| `AbstractController` | `@alliage/webserver` | a set of HTTP routes |
| `AbstractMiddleware` | `@alliage/webserver` | an HTTP middleware |

This is why the `MainProcess` of your application could be run without being declared anywhere as a process: being a service that extends `AbstractProcess` is the declaration.

## When a value must not be shared

A service is shared by everything that runs. A web server handling two requests at the same time calls the same instances for both, so a service cannot keep "the current user" in a plain property: the second request would overwrite the first.

For that, `@alliage/di` has **branches**. `fork` runs a function in a branch of its own, and a `BranchState` is a value that each branch sees separately:

```typescript
import { BranchState, fork } from "@alliage/di";

const recipient = new BranchState("nobody");

await Promise.all([
  fork(async () => {
    recipient.set("Ada"); // everything called from here reads "Ada"…
  }),
  fork(async () => {
    recipient.set("Linus"); // …and from here, "Linus"
  }),
]);

recipient.get(); // "nobody"
```

The services stay single instances; only the value follows the execution. The cost is that it travels invisibly: when passing an argument does the job, pass the argument. The [README of `@alliage/di`](https://github.com/alliage-framework/framework/tree/beta/packages/di#branches) has the details.

## What you get in return: testability

A service never reaches for its dependencies, so nothing has to be intercepted or patched to test it. You build it by hand with whatever you want:

```typescript title="src/processes/__tests__/main.test.ts"
const messageFactory = { createHelloMessage: () => "Hi!" } as MessageFactory;
const mainProcess = new MainProcess(messageFactory);

await mainProcess.execute();
```

No container, no framework, no module is involved. The class under test is plain TypeScript.

## When the container is available

Recipes are registered during the initialization, then the container is [frozen](./lifecycle.md#from-four-events-to-a-lifecycle). In an application this is transparent: by the time your code runs, every service exists and can be injected.

You almost never talk to the container directly. If you find yourself wanting to fetch a service by hand, add it to the constructor instead.

## What to remember

- A **service** is a single, shared instance of a class, built on demand by the **service container**.
- **`@Service(name, dependencies)`** declares one; **`config/services.yaml`** says where to look for them.
- Dependencies are explicit and **checked against the constructor** by TypeScript.
- **`allInstancesOf`** and base classes are how a service becomes a process, a listener, a controller.
- What must differ between two things running at the same time goes in a **`BranchState`**, inside a **`fork`**.
- Classes written this way are tested with a simple `new`.

**Practise it:** [Separating concerns with services](../tutorial/separating-concerns-with-services.md) and [Unit testing](../tutorial/unit-testing.md) in the CLI tutorial.

Next: where the values a service needs come from.
