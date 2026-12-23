---
name: add-module-event
description: Add an event to a module — enum entry, event class (read-only or writable), emission at the right point, tests, README and docs.
when-to-use:
  - A module must let others observe or alter one of its steps
  - Another module or an application needs a hook that does not exist yet
when-not-to-use:
  - Listening to an existing event — that is a handler in getEventHandlers(), no new event
  - Adding a lifecycle phase to the kernel — the four kernel events are fixed
---

# Add an event to a module

Read first: [lifecycle and events](/.agents/context/modules/lifecycle-events.md).

## Steps

1. **Name it.** Add an entry to the module's event enum in `src/events.ts`
   (`event.ts` in `builder`): `NAME = '@<module>/<ENUM>/<NAME>'`, following the
   prefix the module already uses. The string is public and permanent.
2. **Read-only or writable?**
   - The module uses the values *after* emitting (a path, a config, arguments)
     and a listener may change them → extend `AbstractWritableEvent`, add
     setters, and make the module **read the values back from the event**.
   - Pure notification (`AFTER_…`, `POST_…`) → extend `AbstractEvent`, getters
     only.
3. **Write the class** with an explicit constructor (positional arguments, in
   the order a listener would expect) and one getter per payload field.
   Getters of object fields return `Object.freeze(...)` when the object must
   not be mutated in place.
4. **Emit it** from the handler, awaited:

   ```ts
   const event = new MyBeforeEvent(path, options);
   await eventManager.emit(event.getType(), event);
   const finalPath = event.getPath();            // writable: read back

   await eventManager.emit(...MyAfterEvent.getParams(path, result)); // read-only
   ```

   Emission is sequential and a throwing listener aborts the step — decide
   whether that is what you want before emitting inside a loop or a
   `Promise.all`.
5. **Pair it.** A `PRE_`/`BEFORE_` event without its `POST_`/`AFTER_` is
   usually half an extension point.
6. **Export** the enum and the classes from `src/index.ts` (already the case
   when it does `export * from './events.js'`).
7. **Tests.** In the module's `__tests__`: the event is emitted with the right
   payload, in the right order relative to the others, and — for a writable
   one — a listener's change is honoured. Add tests for the event classes
   themselves like the existing `events.test.ts` files.
8. **README.** The package README lists its events with their getters and
   setters; add the new one.
9. **Docs.** Update the leaf of the module if it lists its events or its
   pipeline, then [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm nx build @alliage/<module>
pnpm --filter @alliage/<module> test:unit
pnpm test:integration        # when the event changes an existing flow
pnpm lint && pnpm docs:check
```
