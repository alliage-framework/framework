---
name: modules-queue-adapters
description: 'The adapters of the queue module: what each maps the three outcomes of a delivery to, what it exposes natively, its configuration and traps, and what its tests need to run (a real broker).'
---

# Queue adapters

One package per broker, each a module that registers a service extending
`AbstractQueueAdapter` of [`queue`](/.agents/context/modules/queue.md). They
are released with `queue`, in one group. Writing one:
[add-queue-adapter](/.agents/skills/add-queue-adapter/SKILL.md).

What every adapter has in common:

- **Installing it selects it**: its manifest merges `adapter: <name>` into
  `config/queue.yaml` (`mergeYaml`), which asks before replacing another one.
- **The client library is a peer dependency**, like `zod` for `rest-api`: the
  application imports its types and objects to go native, so both must load
  the same copy.
- **Its tests need the broker.** Unit tests mock the client and only check
  what the adapter asks of it; the conformance cases and a two-process
  scenario run against a real one, reached through an environment variable.
  The suite fails at once, saying what to start, when nothing answers: a
  suite that skipped would be green without having tested anything.

## BullMQ (`packages/queue-bullmq`)

Name `bullmq`; Redis at `REDIS_URL` for the tests
(`redis://127.0.0.1:6379` by default).

| Outcome | BullMQ |
|---|---|
| `ack` | the processor function returns |
| `retry(delay)` | `job.moveToDelayed(now + delay, token)` then `DelayedError`: the same job waits again |
| `reject(error)` | `UnrecoverableError` carrying the message and the stack: the failed set |

- **`attempt` is `job.attemptsStarted`**, which BullMQ increments each time
  the job is picked up; `attemptsMade` stays at 0 through delayed moves.
- **Every job is added with `attempts: 1`**, after the native options: the
  queue module retries, and BullMQ doing it too would multiply the attempts.
  `delay` is also the module's. `BullMQSendOptions` leaves the three out.
- A rejection is an `UnrecoverableError` rather than the error itself so that
  a job added natively with more attempts is not retried behind the module's
  back.
- **A worker without an `error` listener throws** on a lost connection: the
  adapter logs it (`BullMQ worker error`).
- `close()` closes the workers first — they wait for their jobs, which may
  still send others — then the queues.
- Queues are created lazily and asynchronously (`getQueue()` returns a
  promise): `PRE_CREATE` is emitted first, and its listeners are awaited.
- `config/queue-bullmq.yaml`: `connection`, `defaultJobOptions` and
  `workerOptions` are `z.looseObject`, passed as they are — they are BullMQ's
  own options, which this module does not describe. The default file sets
  `removeOnComplete` / `removeOnFail`: BullMQ keeps every job otherwise.
- BullMQ 6 has no Redis client of its own anymore (`ioredis` is an optional
  peer): the README installs both.

## Related

- [modules/queue.md](/.agents/context/modules/queue.md)
- [project/ci.md](/.agents/context/project/ci.md)
- [project/testing.md](/.agents/context/project/testing.md)
