---
sidebar_position: 1
title: The philosophy
---

# The philosophy: nothing and anything

> **The question this page answers:** what does the framework actually do, and why so little?

## A framework that does nothing

Alliage rests on two statements that sound contradictory:

- **It does nothing by default.** It has no feature of its own: no router, no configuration system, not even dependency injection.
- **It can do anything you want.** Everything it does, it does through modules, and anyone can write one.

The piece that "does nothing" is called the **kernel**. Here is its whole job:

1. read the list of modules of the application;
2. load them, each one after the modules it depends on;
3. send them an event named `init`;
4. send them one more event, depending on the command you typed: `install`, `build` or `run`.

That's all. The kernel does not know what a service, a configuration file or an HTTP request is.

```text
alliage-scripts run
        │
        ▼
   ┌──────────┐
   │  kernel  │
   └──────────┘
        │  "init", then "run"
        ├──────────────▶  module A
        ├──────────────▶  module B
        └──────────────▶  module C  …

   each module reacts if it has something to do
```

## Why build it that way?

### You only carry what you use

An application that prints a line and an application that serves a REST API share the same kernel and differ only by their list of modules. Nothing you did not ask for is loaded, configured or kept up to date.

### No feature is special

The official modules have no privilege. `@alliage/di`, which provides dependency injection, is plugged into the kernel in exactly the same way as a module you would write this afternoon. Two consequences:

- anything an official module does, yours can do too;
- if one of them does not suit you, you can replace it without forking the framework.

This is what *unopinionated* means here. The templates give you a sensible default set of modules, and that set is a starting point, not a rule.

### Everything is visible

The features of your application are the entries of one file, `alliage-modules.json`. Their settings are the files of `config/`. When you wonder "where does this behaviour come from?", there are only two places to look.

## Three ideas you will meet everywhere

The modules that ship with Alliage share a few habits. Knowing them now makes the next pages predictable.

### 1. Extension goes through events

A module does not offer dozens of options and hooks. It announces what it is about to do and what it has just done, and lets anyone react. You add a behaviour by *listening*, not by subclassing or patching.

→ [Events](./events.md)

### 2. Dependencies are declared, never guessed

A class says what it needs in its constructor, and the application says how to provide it, in plain sight:

```typescript
@Service("main_process", [instanceOf(MessageFactory)])
export default class MainProcess extends AbstractProcess {
  constructor(private readonly messageFactory: MessageFactory) {
    super();
  }
}
```

There is no reflection and no hidden metadata. The side effect is that every class can be tested with a simple `new`.

→ [Services and dependency injection](./services.md)

### 3. You become something by extending a class

A service is a *process* because it extends `AbstractProcess`, a *controller* because it extends `AbstractController`, a *build task* because it extends `AbstractTask`. There is no registry to fill in: modules look for the services of the kind they handle.

→ [Processes](./processes.md), [Web applications](./web.md)

## What it costs, honestly

This design has a price, and it is better to know it up front:

- **More moving parts.** The starter application has eleven modules. You do not have to know them by heart, but you will see their names.
- **A little more to write.** Dependencies are listed explicitly, where other frameworks infer them.
- **Indirection.** Behaviour attached through an event is not visible where the event is emitted. The remedy is that events are named, typed and documented in the `README` of the module that emits them.

In exchange, an Alliage application has no magic: you can follow any behaviour back to a module, a configuration file or a line of your code.

## What to remember

- The **kernel** loads modules and sends them four events: `init`, then `install`, `build` or `run`.
- **Every feature is a module**, including the ones that feel fundamental.
- Modules cooperate through **events**, **declared dependencies** and **base classes**.

Next: what a module is, concretely.
