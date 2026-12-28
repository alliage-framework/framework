---
name: add-module-event
description: Add an event to a module — its class declared once with defineEvent (name, payload, writable fields), emission at the right point, tests, README and docs.
when-to-use:
  - A module must let others observe or alter one of its steps
  - Another module or an application needs a hook that does not exist yet
when-not-to-use:
  - Listening to an existing event — that is an on(EventClass, handler) binding in getEventHandlers(), no new event
  - Adding a lifecycle phase to the kernel — the four kernel events are fixed
---

# Add an event to a module

Read first: [lifecycle and events](/.agents/context/modules/lifecycle-events.md).

## Steps

1. **Name it.** `@<module>/<GROUP>/<NAME>`, following the prefix the module
   already uses. The string is public and permanent. It is written once, in
   the class of step 3: there is no enum of names.
2. **What may a listener change?**
   - The module uses a value *after* emitting (a path, a config, arguments)
     and a listener may replace it → list the field in `writable`, and make
     the module **read it back from the event**.
   - An object or an array that must not be mutated in place → list the field
     in `frozen`.
   - Pure notification (`AFTER_…`, `POST_…`) → no option.
3. **Declare the class** in `src/events.ts` (`event.ts` in `builder`):

   ```ts
   export class MyBeforeEvent extends defineEvent<{ path: string; options: Options }>()(
     '@my-module/MY_EVENTS/BEFORE',
     { writable: ['path'], frozen: ['options'] },
   ) {}
   ```

   The getters and setters come from the fields of the payload; no field is
   optional (`| undefined` instead). Two events of the same shape share the
   payload type, not a base class.
4. **Emit it** from the handler, awaited:

   ```ts
   const event = await eventManager.emit(new MyBeforeEvent({ path, options }));
   const finalPath = event.getPath();            // writable: read back

   await eventManager.emit(new MyAfterEvent({ path, result }));
   ```

   Emission is sequential and a throwing listener aborts the step — decide
   whether that is what you want before emitting inside a loop or a
   `Promise.all`.
5. **Pair it.** A `PRE_`/`BEFORE_` event without its `POST_`/`AFTER_` is
   usually half an extension point.
6. **Export** the class from `src/index.ts` (already the case when it does
   `export * from './events.js'`).
7. **Tests.** In the module's `__tests__`: the event is emitted with the right
   payload, in the right order relative to the others, and — for a writable
   one — a listener's change is honoured. Add a row for the event to the
   table of the module's `events.test.ts`: its name, written out (that table
   is what pins the public names), its fields and which are writable or
   frozen. The accessors themselves are tested once, in `packages/lifecycle`:
   only a method the class adds needs its own test.
8. **End-to-end test.** The mocked event manager of the unit tests proves
   nothing about a real one: in the scenario of the module's integration
   suite, a listener traces the event — and changes what it carries when it
   is writable — and a case asserts on the trace and on the effect
   ([why](/.agents/context/project/testing.md#every-change-is-covered-end-to-end),
   [how](/.agents/skills/add-integration-test/SKILL.md)).
9. **README.** The package README lists its events with their getters and
   setters; add the new one.
10. **Docs.** Update the leaf of the module if it lists its events or its
   pipeline, then [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm nx build @alliage/<module>
pnpm --filter @alliage/<module> test:unit
pnpm nx test:integration <suite>   # the suite whose listener traces the event; all of them when the event changes an existing flow
pnpm lint && pnpm docs:check
```
