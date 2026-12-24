---
name: framework-kernel
description: 'The Kernel: the four events, how modules are ordered and filtered by environment, what init receives, the primitive container and when it freezes.'
---

# The kernel

`packages/framework/src/core/kernel/index.ts`. It is the only thing the
framework does: instantiate modules in order and call their handlers.

## Events

Four kernel events: `init`, `install`, `build`, `run`. A script triggers
exactly two of them — `init`, then its own:

1. the modules allowed in the current environment are selected;
2. they are instantiated in dependency order, and the handlers they return
   from `getKernelEventHandlers()` for `init` and the script's event are
   collected in that order;
3. every `init` handler runs, sequentially, awaited;
4. the primitive container is **frozen**;
5. every handler of the script's event runs, sequentially, awaited.

An `init` handler receives `(args, env, container, context)` where `context`
is an `INITIALIZATION_CONTEXT` (`INSTALL`, `BUILD` or `RUN`) telling which
script is running; the other handlers receive `(args, env, container)`.

Handlers are instance properties written as arrow functions
(`onInit = async (…) => {}`) because the kernel calls them detached from the
instance.

## Ordering and environments

A module is instantiated after everything in its `deps`, depth first, once.
Two errors come from here:

- `UnknownModuleError` — a `deps` entry is not a key of `alliage-modules.json`.
- `CircularReferenceError` — two modules depend on each other.

The environment only filters the **starting list**: a module whose `envs` is
non-empty and does not contain the current environment is skipped, unless a
selected module lists it in its `deps` — dependencies are loaded whatever
their `envs` say. A `development`-only module is therefore loaded in
production as soon as a production module depends on it.

The script applies the same selection before the kernel exists: it **imports
only what the kernel will instantiate**
([scripts](/.agents/context/framework/scripts.md#how-modules-are-imported)).
A module the environment excludes and no selected module depends on is never
imported, so it does not have to be installed; one that a selected module
lists in its `deps` does.

## The primitive container

A `Map` handed to every handler, seeded by the script (`is_main_script`). It
exists so that modules can share things **before** any dependency injection
exists: `@alliage/di` puts the `service_container` in it during `init`, and
everything else goes through that. It only has `get` and `set`: nothing needs
to remove an entry. After `init` it is frozen — `set` throws
`FrozenContainerError`.

`is_main_script` is `true` for the script started from the command line and
`false` for the nested install scripts the module installer runs; the error
handler only installs its process-wide handlers when it is `true`.

## What the kernel does not know

Services, configuration, sub-events (`PRE_INIT`, `POST_RUN`…), processes: all
of it is modules. The finer events come from
[`@alliage/lifecycle`](/.agents/context/modules/lifecycle-events.md), which is
the module almost everything else builds on.

## Related

- [framework/scripts.md](/.agents/context/framework/scripts.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
- [architecture/application-anatomy.md](/.agents/context/architecture/application-anatomy.md)
