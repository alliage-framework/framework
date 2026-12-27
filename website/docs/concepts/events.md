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
     ●  PreExecuteEvent     ─▶  your logger, your metrics
     │
     │  execute()
     │
     ●  PostTerminateEvent  ─▶  your logger, your cleanup
     ▼
```

## The event manager

Events go through one object, the **event manager**, a service provided by `@alliage/lifecycle`. An event is an object, and **its class is what identifies it**: `on(EventClass, listener)` subscribes to the events of a class, and `emit(event)` emits one.

Three rules describe how it behaves:

1. **Listeners run one after the other**, each one awaited before the next starts. A listener can be `async`.
2. **They run in the order they were subscribed**, which follows the order of the modules: the listeners of a module run after those of the modules it depends on. A listener that must come earlier or later says so with a priority: `on(EventClass, listener, { priority: 10 })`. It is `0` by default, and the higher ones run first.
3. **An error stops everything.** If a listener throws, the following ones are not called and the error reaches the emitter.

Events are therefore not "fire and forget": emitting an event means *waiting for everyone who has something to say*.

## Listening to an event

In an application, you listen to events with a service that extends `AbstractEventsListener`:

```typescript title="src/services/process-logger.ts"
import { AbstractEventsListener } from "@alliage/events-listener-loader";
import { on } from "@alliage/lifecycle";
import { PreExecuteEvent } from "@alliage/process-manager";
import { Service } from "@alliage/service-loader";

@Service("process_logger")
export default class ProcessLogger extends AbstractEventsListener {
  getEventHandlers() {
    return [on(PreExecuteEvent, this.handlePreExecute)];
  }

  handlePreExecute = (event: PreExecuteEvent) => {
    console.log(`Starting ${event.getProcess().getName()}`);
  };
}
```

That is all. `getEventHandlers()` returns the list of what the listener listens to, each event class bound to its handler with `on()`. There is nothing to register anywhere: the class is a service, it extends the right base class, so `@alliage/events-listener-loader` [finds it](./services.md#all-the-services-of-this-kind) and subscribes its handlers.

The class does one more thing: it **types the handler**. `on(PreExecuteEvent, …)` only accepts a handler written for a `PreExecuteEvent`, so binding the wrong handler to an event is a compile error, not a surprise at run time.

Look at what did *not* change: the process, and the process manager. The logging was added from the outside.

:::note[Why arrow functions?]
Handlers are written as arrow-function properties (`handlePreExecute = (event) => {…}`) so that `this` still refers to the listener when the event manager calls them.
:::

A listener is a service like any other: it can have dependencies, read parameters and be unit tested by calling its handlers with a fake event.

### Which events exist?

Each module documents the events it emits in its `README`. The ones you will use most:

| Events | Emitted by | When |
|---|---|---|
| `PreRunEvent`, `RunEvent`, `PostRunEvent`, and the same for `Build` and `Install` | `@alliage/lifecycle` | Around the work of each script |
| `PreConfigureEvent`, `PreExecuteEvent`, `PostTerminateEvent`… | `@alliage/process-manager` | Before and after a process is configured, executed, terminated |
| `AdapterPreRequestEvent`, `AdapterPreControllerEvent`… | `@alliage/webserver` | Around each HTTP request and each controller action |
| `BuilderBeforeTaskEvent`, `BuilderAfterTaskEvent`… | `@alliage/builder` | Around each build task |

One exception, already mentioned: your listeners are subscribed at the end of the initialization, so they cannot listen to the three events of the initialization (`PreInitEvent`, `InitEvent`, `PostInitEvent`).

## Events that can be changed

Some events are only informative. Others are **writable**: a listener can modify what they carry, and the emitter uses the modified value afterwards.

```typescript
handlePreExecute = (event: PreExecuteEvent) => {
  // Run another process instead of the one that was asked
  event.setProcess(this.maintenanceProcess);
};
```

This is what makes events a real extension mechanism, and not only a notification system. Writable events are usually named `Pre…` or `Before…`: they are emitted before the module uses the values, precisely so that you can change them. The `README` of each module says which of its events are writable, and what can be changed.

## Emitting your own events

Your services can offer the same extension points as the modules. An event is declared once, as a class: its name, what it carries, and what a listener may change.

```typescript title="src/services/message-factory.ts"
import { instanceOf } from "@alliage/di";
import { defineEvent, EventManager } from "@alliage/lifecycle";
import { Service } from "@alliage/service-loader";

export class CreateHelloMessageEvent extends defineEvent<{ name: string; message: string }>()(
  "message_factory/create_hello_message",
  { writable: ["message"] },
) {}

@Service("message_factory", [instanceOf(EventManager)])
export default class MessageFactory {
  constructor(private readonly eventManager: EventManager) {}

  async createHelloMessage(name: string) {
    const event = await this.eventManager.emit(
      new CreateHelloMessageEvent({ name, message: `Hello, ${name}!` }),
    );

    // Read the value back: a listener may have changed it
    return event.getMessage();
  }
}
```

`defineEvent` writes the class for you: a getter for each field of the payload (`getName()`, `getMessage()`) and a setter for each field listed in `writable` (`setMessage()`). A listener subscribes with `on(CreateHelloMessageEvent, …)`, like for the events of a module.

Four things make a good event:

- **a name that cannot collide**, prefixed by what emits it;
- **getters rather than the payload itself**, so that listeners do not depend on its shape. `defineEvent` generates them;
- **setters only for what may be changed**: a field is read-only unless it is listed in `writable`;
- **the emitter reads the values back** from the event that `emit()` returns.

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
- In an application, a listener is a **service extending `AbstractEventsListener`**, which binds each event **class** to a handler with `on()`. The class is also what types the handler.
- **Writable events** let a listener change what the emitter does next.
- Events are how you extend a module, and how you make your own code extensible.

**Practise it:** [Event-driven architecture](../tutorial/event-driven-architecture.md), [Custom events](../tutorial/custom-events-for-extensibility.md) and [Writable events](../tutorial/writable-events-for-data-transformation.md) in the CLI tutorial.

Next: the object the `run` script executes.
