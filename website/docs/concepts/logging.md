---
sidebar_position: 11
title: Logging
---

# Logging

> **The question this page answers:** how do I know what my application is doing, and how do I make it tell me?

## A log is a sentence in a story

When something goes wrong in production, nobody was watching. What remains is what the application wrote while it worked. Read from top to bottom, these lines should tell what happened: it started, it loaded this, it received that, it failed here, for this reason.

So a good log is not a cry for help printed in a `catch`. It is a sentence, written at each step that matters, by the part of the application that did the step.

In Alliage this is the job of the `@alliage/logger` module. It is not part of the starter application; add it like any [module](./modules.md#adding-a-module):

```bash
yarn add @alliage/logger
yarn alliage:install @alliage/logger
```

The installation copies `config/logger.yaml` into your project.

## Asking for a logger

A logger is a [dependency](./services.md#the-five-kinds-of-dependencies), like a service or a parameter:

```typescript title="src/services/message-factory.ts"
import { logger, Logger } from "@alliage/logger";
import { Service } from "@alliage/service-loader";

@Service("message_factory", [logger("app.messages")])
export default class MessageFactory {
  constructor(private readonly log: Logger) {}

  createHelloMessage(name: string) {
    this.log.debug("Message created", { name });
    return `Hello, ${name}!`;
  }
}
```

Two things are worth noticing.

**The name in `logger("app.messages")` is a scope.** Every part of the application writes under its own: your services under names you choose, each Alliage module under its own name. A scope contains what is below it, so `app` means `app.messages`, `app.orders` and the rest. This is what lets you say later "show me everything about orders, and only the errors of the rest".

**The message is a fixed sentence, and what varies travels beside it.** `"Message created"` never changes; the name is a **field**. A tool can then count the messages created or find those of one user, which it cannot do with `` `Message created for ${name}` ``.

## Levels

Each line has a level, which says who it is for:

| Level | Who reads it |
|---|---|
| `trace`, `debug` | You, while understanding a behaviour |
| `info` | Whoever runs the application: it started, it is listening, it is done |
| `warn` | Something unexpected happened, and was handled |
| `error`, `fatal` | An operation failed; the application cannot go on |

The application logs at every level, all the time. The configuration decides what is kept.

## Deciding what is written, and where

```yaml title="config/logger.yaml"
level: "$(LOG_LEVEL?info)"
scopes:
  app.messages: debug
transports:
  - type: console
    format: "$(LOG_FORMAT?json)"
  - type: file
    path: var/log/errors.log
    level: error
```

- `level` is the level from which lines are kept, and `scopes` changes it for one part of the application.
- A **transport** is a destination. Each one can keep only some levels and some scopes.
- The values come from [environment variables](./configuration.md#values-that-depend-on-where-the-application-runs), so the same application is talkative on your machine and quiet in production.

With `LOG_FORMAT=pretty`, a run reads like this:

```text
[10:42:07.120] INFO: (lifecycle) Script starting {"script":"run","environment":"production"}
[10:42:07.141] INFO: (config-loader) Configuration loaded {"files":4}
[10:42:07.198] DEBUG: (app.messages) Message created {"name":"Alliage"}
```

The first two lines were not written by your code. The logger tells what the modules it is built on are doing, by [listening to their events](./events.md). Your own lines come in between, and together they are the story.

In production, the default `json` format writes one object per line, which is what log collectors expect:

```text
{"level":"debug","time":"2026-01-02T10:42:07.198Z","scope":"app.messages","name":"Alliage","message":"Message created"}
```

Logs go to the **standard error** by default. The standard output stays what your process prints for whoever called it, like the greeting of `MainProcess`.

## Fields that follow a request

Imagine an order going through five services. Each one logs, and you want every line to carry the order's number, without passing it to every method.

Services are [shared](./services.md#when-a-value-must-not-be-shared), so the number cannot live in one of them. It lives in the **branch**: whoever starts the work binds the field, and every logger called from there adds it.

```typescript
import { fork } from "@alliage/di";

await fork(async () => {
  this.loggers.bind({ orderId: order.id });
  await this.orders.place(order); // every line logged from here carries orderId
});
```

`this.loggers` is the `LoggerFactory` service, injected with `instanceOf(LoggerFactory)`.

## What it costs

- A line that is not kept costs almost nothing, but building its fields does. When a field is expensive to compute, check `log.isLevelEnabled("debug")` first.
- Never log a secret: a password, a token, a whole configuration. `redact` in `config/logger.yaml` hides fields by their path, as a safety net and not as a habit.
- A scope is a name other people will write in their configuration. Choose it once.

Transports of your own, processors that enrich every line and the full list of options are in the [README of `@alliage/logger`](https://github.com/alliage-framework/framework/tree/beta/packages/logger#readme).

## What to remember

- Logs tell a **story**: one fixed sentence per step that matters, with the data in **fields**.
- A logger is injected with **`logger("scope")`**; scopes are nested names.
- **`config/logger.yaml`** decides the levels, by scope, and the **transports** the lines go to.
- **`bind`** inside a **`fork`** attaches fields to everything logged during one piece of work.

Next: all the pieces, in one picture.
