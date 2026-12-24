---
sidebar_position: 6
title: Events
---

# Events

> **The question this page answers:** how do you add behaviour to something you did not write, without modifying it?

## The idea

You have seen that the kernel talks to the modules with events, and that `@alliage/lifecycle` refines them. The same mechanism is open to everything in the application:

- a piece of code **emits** an event to say "this is about to happen" or "this just happened";
- any number of **listeners** react to it;
- the emitter does not know who is listening, or whether anyone is.

This is the answer of Alliage to the question every framework has to face: *how do I customize this?* A module does not try to foresee your needs with options. It tells you what it is doing, at each step, and lets you step in.

```text
process manager
     │
     ●  PRE_EXECUTE     ─▶  your logger, your metrics
     │
     │  execute()
     │
     ●  POST_TERMINATE  ─▶  your logger, your cleanup
     ▼
```

## The event manager

Events go through one object, the **event manager**, a service provided by `@alliage/lifecycle`. It has two methods: `on(type, listener)` and `emit(type, event)`.

Three rules describe how it behaves:

1. **Listeners run one after the other**, each one awaited before the next starts. A listener can be `async`.
2. **They run in the order they were subscribed**, which follows the order of the modules: the listeners of a module run after those of the modules it depends on.
3. **An error stops everything.** If a listener throws, the following ones are not called and the error reaches the emitter.

Events are therefore not "fire and forget": emitting an event means *waiting for everyone who has something to say*.

## Listening to an event

In an application, you listen to events with a service that extends `AbstractEventsListener`:

```typescript title="src/services/process-logger.ts"
import { AbstractEventsListener, EventHandlers } from "@alliage/events-listener-loader";
import { PROCESS_EVENTS, PreExecuteEvent } from "@alliage/process-manager";
import { Service } from "@alliage/service-loader";

@Service("process_logger")
export default class ProcessLogger extends AbstractEventsListener {
  getEventHandlers(): EventHandlers {
    return {
      [PROCESS_EVENTS.PRE_EXECUTE]: this.handlePreExecute,
    };
  }

  handlePreExecute = (event: PreExecuteEvent) => {
    console.log(`Starting ${event.getProcess().getName()}`);
  };
}
```

That is all. There is nothing to register anywhere: the class is a service, it extends the right base class, so `@alliage/events-listener-loader` [finds it](./services.md#all-the-services-of-this-kind) and subscribes its handlers.

Look at what did *not* change: the process, and the process manager. The logging was added from the outside.

:::note[Why arrow functions?]
Handlers are written as arrow-function properties (`handlePreExecute = (event) => {…}`) so that `this` still refers to the listener when the event manager calls them.
:::

A listener is a service like any other: it can have dependencies, read parameters and be unit tested by calling its handlers with a fake event.

### Which events exist?

Each module documents the events it emits in its `README`. The ones you will use most:

| Events | Emitted by | When |
|---|---|---|
| `RUN_EVENTS`, `BUILD_EVENTS`, `INSTALL_EVENTS` | `@alliage/lifecycle` | Around the work of each script |
| `PROCESS_EVENTS` | `@alliage/process-manager` | Before and after a process is configured, executed, terminated |
| `ADAPTER_EVENTS` | `@alliage/webserver` | Around each HTTP request and each controller action |
| `BUILDER_EVENTS` | `@alliage/builder` | Around each build task |

One exception, already mentioned: your listeners are subscribed at the end of the initialization, so they cannot listen to `INIT_EVENTS`.

## Events that can be changed

Some events are only informative. Others are **writable**: a listener can modify what they carry, and the emitter uses the modified value afterwards.

```typescript
handlePreExecute = (event: PreExecuteEvent) => {
  // Run another process instead of the one that was asked
  event.setProcess(this.maintenanceProcess);
};
```

This is what makes events a real extension mechanism, and not only a notification system. Writable events are usually named `PRE_…` or `BEFORE_…`: they are emitted before the module uses the values, precisely so that you can change them. The `README` of each module says which of its events are writable, and what can be changed.

## Emitting your own events

Your services can offer the same extension points as the modules. An event is a small class with a unique name:

```typescript title="src/services/message-factory.ts"
import { instanceOf } from "@alliage/di";
import { AbstractWritableEvent, EventManager } from "@alliage/lifecycle";
import { Service } from "@alliage/service-loader";

export enum MESSAGE_FACTORY_EVENTS {
  CREATE_HELLO_MESSAGE = "message_factory/create_hello_message",
}

export class CreateHelloMessageEvent extends AbstractWritableEvent<
  MESSAGE_FACTORY_EVENTS.CREATE_HELLO_MESSAGE,
  { message: string }
> {
  constructor(message: string) {
    super(MESSAGE_FACTORY_EVENTS.CREATE_HELLO_MESSAGE, { message });
  }

  getMessage() {
    return this.getWritablePayload().message;
  }

  setMessage(message: string) {
    this.getWritablePayload().message = message;
    return this;
  }
}

@Service("message_factory", [instanceOf(EventManager)])
export default class MessageFactory {
  constructor(private readonly eventManager: EventManager) {}

  async createHelloMessage(name: string) {
    const event = new CreateHelloMessageEvent(`Hello, ${name}!`);
    await this.eventManager.emit(event.getType(), event);

    // Read the value back: a listener may have changed it
    return event.getMessage();
  }
}
```

Four things make a good event:

- **a name that cannot collide**, prefixed by what emits it;
- **a class with getters**, so that listeners do not depend on the shape of the payload;
- **setters only for what may be changed** (`AbstractEvent` for a read-only event, `AbstractWritableEvent` otherwise);
- **the emitter reads the values back** from the event after emitting it.

Once published, the name of an event is part of your public interface: others depend on it.

## Events or dependencies?

Both connect two pieces of code, in opposite directions:

| Use a **dependency** when… | Use an **event** when… |
|---|---|
| the caller needs a result to do its job | the emitter works fine with no listener at all |
| there is exactly one provider | any number of parties may react |
| the relation is part of the design | the behaviour is an addition: logging, metrics, auditing, a transformation |

A good test: if removing the other class would break the feature, it is a dependency. If it would only remove an extra, it is a listener.

## What to remember

- Events are **emitted** by one party and handled by any number of **listeners**, through the **event manager**.
- Listeners run **in sequence** and are **awaited**; an error interrupts the chain.
- In an application, a listener is a **service extending `AbstractEventsListener`**.
- **Writable events** let a listener change what the emitter does next.
- Events are how you extend a module, and how you make your own code extensible.

**Practise it:** [Event-driven architecture](../tutorial/event-driven-architecture.md), [Custom events](../tutorial/custom-events-for-extensibility.md) and [Writable events](../tutorial/writable-events-for-data-transformation.md) in the CLI tutorial.

Next: the object the `run` script executes.
