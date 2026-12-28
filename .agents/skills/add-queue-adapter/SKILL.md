---
name: add-queue-adapter
description: Add a queue adapter for a message broker — the module package, the methods of AbstractQueueAdapter and the three outcomes of a delivery, the native doors, the conformance cases against a real broker, CI, tests and docs.
when-to-use:
  - Supporting another message broker or job queue library in the queue module
when-not-to-use:
  - Changing what a queue does for every broker (retries, routing, events) — that is the queue module, see modules/queue.md
  - An adapter of the web server — see add-webserver-adapter
---

# Add a queue adapter

Read first: [queue](/.agents/context/modules/queue.md#what-is-the-modules-and-what-is-the-adapters),
[queue adapters](/.agents/context/modules/queue-adapters.md), and
[add-module](/.agents/skills/add-module/SKILL.md) for what every module
package needs. Copy from `packages/queue-bullmq`.

## Steps

1. **Check the broker can do the three outcomes** before writing anything:
   acknowledge a job, deliver it again after a delay with a count of its
   attempts, and set it aside for good. A spike against a real broker settles
   it in a few minutes; a broker that cannot delay needs a mechanism of the
   adapter (in AMQP, a queue with a TTL that dead-letters back).
2. **Package** `packages/queue-<broker>`, as in
   [add-module](/.agents/skills/add-module/SKILL.md). Peer dependencies:
   `@alliage/queue` and **the client library** (the application uses its
   types to go native). Manifest: `@alliage/queue` in `dependencies`,
   `copyFiles` for `config/queue-<broker>.yaml`, and a `mergeYaml` setting
   `adapter: <name>` in `config/queue.yaml`.
3. **The adapter**, a service extending `AbstractQueueAdapter`:
   - `getName()`: a constant, the value of `adapter` in the configuration;
   - `send()`: returns the id of the job; honours `delay`; spreads `native`
     first, then what the queue module decides (delay, retries);
   - `consume()`: one consumer per queue with the given `concurrency`; builds
     each delivery with `id`, `name`, `data`, `attempt` and `native`, and maps
     `ack` / `retry(delay)` / `reject(error)`;
   - `close()`: stops consuming, **waits for the handlers in progress**, then
     closes the connections; does nothing when it was never used.

   No connection in the constructor. No retry policy, no routing, no event of
   the queue module: those are `QueueWorker`'s.
4. **Native doors.** Export the type of the `native` send options; give the
   broker's own object as `delivery.native`; expose what the adapter holds
   (`getQueue()`, the connection…) as public methods; emit a writable
   `PRE_CREATE` event before creating what has options
   ([add-module-event](/.agents/skills/add-module-event/SKILL.md)).
5. **Unit tests** with the client mocked: what the adapter asks of it, for
   each method and each outcome. Coverage stays at 100%.
6. **Conformance cases**, in `integration-tests/conformance.test.ts`, against
   a real broker whose address comes from an environment variable:

   ```ts
   import { adapterConformanceCases } from '@alliage/queue/dist/conformance.js';

   beforeAll(assertBrokerIsReachable); // fails with what to start
   it.each(adapterConformanceCases)('$name', ({ run }) => run(() => new MyAdapter(…)));
   ```

   A case the broker cannot pass is a gap in the adapter, not a case to
   remove. A behaviour every adapter must have and no case pins is a new case
   in `packages/queue/src/conformance.ts`, with the mistake it catches.
7. **A scenario** with two processes — one sends, `queue:work` processes —
   copied from `packages/queue-bullmq/integration-tests/main-scenario`: the
   installation, jobs waiting in the broker, retries, a native option, a
   graceful stop, where a rejected job is kept and with what, and each event
   of the adapter through a listener that changes what it carries — asserted
   by asking the broker, from the test. When anything can publish to the
   broker, also a message the application did not send, and one that cannot
   be a job. Give each run keys of its own (a prefix): the broker of the
   tests is shared and is not emptied.
8. **CI.** Add the broker as a service of the `test` job in
   `.github/workflows/ci.yml`, with its environment variable
   ([ci](/.agents/context/project/ci.md)).
9. **Release.** Add the package to the `queue` group of `nx.json`.
10. **Docs.** The package's `README.md` (installation with the client
    library, configuration, the table of what the queue's notions become, the
    native doors); a section in
    [queue adapters](/.agents/context/modules/queue-adapters.md); a line in
    the adapters table of `packages/queue/README.md` and in
    [packages](/.agents/context/architecture/packages.md); then
    [sync-agent-docs](/.agents/skills/sync-agent-docs/SKILL.md).

## Check

```bash
pnpm install
pnpm nx build @alliage/queue-<broker>
pnpm --filter @alliage/queue-<broker> test:unit
pnpm nx test:integration @alliage/queue-<broker>   # needs the broker
pnpm lint && pnpm docs:check
```
