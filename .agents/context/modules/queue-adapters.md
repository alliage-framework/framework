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
  The scenario is where what is the adapter's own is asserted: its events (a
  listener changes what the queue, the worker, the stream or the consumer is
  created with, and the test asks the broker), its configuration, its native
  doors, where a rejected job is kept, and — for the brokers anything can
  publish to — messages the application did not send.
  The suite fails at once, saying what to start, when nothing answers: a
  suite that skipped would be green without having tested anything.

## BullMQ (`packages/queue-bullmq`)

Name `bullmq`, over `bullmq`; Redis at `REDIS_URL` for the tests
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

## RabbitMQ (`packages/queue-rabbitmq`)

Name `rabbitmq`, over `amqplib`; a broker at `AMQP_URL` for the tests
(`amqp://guest:guest@127.0.0.1:5672` by default). No plugin is needed.

A job is a **persistent message of a durable queue** on the default exchange:
`messageId` is its id, `type` its name, the body its data in JSON, the
`x-attempt` header its attempt. That is plain AMQP on purpose: anything can
publish a job, and a message without those is still delivered (attempt 1, an
id given on the spot, the processor without names).

| Outcome | RabbitMQ |
|---|---|
| `ack` | `channel.ack` |
| `retry(delay)` | the message is **published again** to wait, with `x-attempt + 1` and the same `messageId`, then acknowledged |
| `reject(error)` | published to `<queue>.failed` (durable) with the `x-error` header, then acknowledged |

- **RabbitMQ does not delay messages.** A delayed job is published to
  `<queue>.delay.<ms>`, a queue nothing consumes, declared with that TTL and a
  dead-letter route back to the queue. One queue *per delay*, because a
  per-message TTL only expires the head of a queue: a short delay would wait
  behind a long one. They carry `x-expires` (TTL + one minute), so arbitrary
  delays do not leave queues behind, and are therefore declared at each use.
- **Publish, then acknowledge**, on a confirm channel: the copy is in the
  broker before the original leaves it. A crash between the two delivers the
  job twice, never zero times.
- **Rejected messages are republished rather than nack-ed to a dead-letter
  exchange**: a nack cannot carry the reason, and a dead-letter argument on
  the main queue would refuse every queue that already exists without it.
  The main queue is declared `durable` and nothing else.
- **A body that is not JSON never reaches a processor**: the adapter moves it
  to `<queue>.failed` itself and logs it. It is the one decision an adapter
  takes, because there is nothing the worker could be given.
- **Concurrency is the prefetch** of a channel per consumed queue: every
  unacknowledged message has a handler in progress, so `close()` (cancel the
  consumers, wait for the handlers, close the connection) leaves nothing
  half-delivered.
- **Recovery is amqplib's** (`connect(url, { recovery })`): its `setup` hook
  runs at each connection, and is where the adapter creates its confirm
  channel and consumes again for every known consumer. Everything of the
  previous connection is forgotten there (the declared queues too).
  `initialMaxRetries: 0` by default: an unreachable broker fails the first
  job instead of making it wait for ever. `waitForConnect: false` then
  `waitForConnect()`, to attach the `error` listener before the first attempt
  — without one, amqplib's error is an uncaught one.
- Recovery is not covered by an automated test (nothing in CI can cut the
  connection of a service container): it was checked by hand with
  `rabbitmqctl close_all_connections`, and the unit tests call `setup` again.
- The conformance cases leave durable queues with random names in the broker
  (`conformance-…`): harmless in CI, to clear now and then on a broker that is
  kept (`rabbitmqctl` or the management UI).

## NATS JetStream (`packages/queue-nats`)

Name `nats`, over `@nats-io/transport-node` and `@nats-io/jetstream`; a server
with JetStream at `NATS_URL` for the tests (`nats://127.0.0.1:4222` by
default, `nats-server -js`).

**One stream for every queue** (`stream`, work queue retention, subjects
`<subjectPrefix>.>`), one subject and one durable consumer per queue. One
stream rather than one per queue: stream names cannot hold what a queue name
may, and an operator has one thing to size and replicate. A job is a message
whose headers say which job it is: `Job-Id`, `Job-Name`, `Job-Attempt`.

| Outcome | JetStream |
|---|---|
| `ack` | `msg.ack()` |
| `retry(delay)` | the message is **published again** with `Job-Attempt + 1` (and `Job-Not-Before`), then acknowledged |
| `reject(error)` | published on `<subject>.failed` with a `Job-Error` header, then acknowledged |

- **The attempt and the id are headers, not the server's delivery count and
  sequence**, and a retry is a new message — the RabbitMQ way, though
  JetStream has `nak(delay)` and a delivery count. Counting from the server
  was tried and is ambiguous: a delayed job is given back once before its
  first real attempt *unless* it is picked up late, and nothing in the message
  tells the two apart. It would also count as attempts the deliveries after a
  worker died.
- **JetStream (2.10) does not delay a first delivery.** A delayed job carries
  `Job-Not-Before`; a worker that gets it early gives it back with
  `nak(time left)` and does not call the handler.
- **Concurrency is how many jobs a worker has asked for and not finished**:
  the worker pulls one message (`consumer.next()`) each time it has a free
  slot. `max_ack_pending` would be the wrong tool: it is a setting of the
  consumer, shared by every worker process of the queue.
- **`msg.working()` every `ackWait / 3`** while a handler runs: the server
  delivers again what is not acknowledged within `ackWait`, which a long job
  would otherwise hit.
- `consumer.next()` cannot expire in less than a second: `close()` waits that
  long at most for a worker that has nothing to do, and every conformance case
  takes about a second for it.
- **The stream is created only when it does not exist**, and never updated:
  one an operator sized is left alone. `PRE_CREATE` events give its
  configuration, and that of each consumer, to listeners.
- A message pulled just as the adapter closes is given back at once (`nak()`).
- Reconnection is the client's; the adapter only lifts its default limit of
  ten attempts (`maxReconnectAttempts: -1`), after which a worker would stop
  for good.
- The Ubuntu package of the server is 2.10: what was tested here. The stream
  of each test run is deleted at the end of it.

## Related

- [modules/queue.md](/.agents/context/modules/queue.md)
- [project/ci.md](/.agents/context/project/ci.md)
- [project/testing.md](/.agents/context/project/testing.md)
