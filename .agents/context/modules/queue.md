---
name: modules-queue
description: 'The queue module: queues declared in the configuration, processors routed by job name, the worker and what it decides (retries, outcomes), the adapter contract and its conformance cases, the three ways to reach the broker natively, the memory adapter, shutdown.'
---

# Queue

`packages/queue`. Jobs sent to a message queue and processed in the
background, **whatever the broker**: the module defines what a queue is and
owns the behaviour, an adapter carries the jobs — the split of the
[web server](/.agents/context/web/webserver.md) and its adapters. It depends
on nothing above `process-manager`: a CLI application uses it without a web
server. Public API: `packages/queue/README.md`. The adapters:
[queue-adapters](/.agents/context/modules/queue-adapters.md).

## The pieces

| | Role |
|---|---|
| `config/queue.yaml` (`src/config.ts`) | `adapter`, and `queues`: `concurrency` and `retry` of each |
| `QueueManager` / `Queue` (`src/queue.ts`) | the queues of the configuration, the adapter selected by name; `Queue.send()` |
| `queue(name)` (`src/dependencies.ts`) | a `derived` dependency on one `Queue`, like `logger(scope)` |
| `AbstractJobProcessor` (`src/processor.ts`) | `getQueueName()`, `getJobNames()`, `process(job)` |
| `QueueWorker` (`src/worker.ts`) | consumes the queues, routes each job, decides what becomes of it |
| `WorkProcess` (`src/process/`) | the `queue:work` process |
| `AbstractQueueAdapter`, `MemoryQueueAdapter` (`src/adapter/`) | the contract, and the built-in adapter |
| `adapterConformanceCases` (`src/conformance.ts`) | the contract as executable cases |

## What is the module's, and what is the adapter's

**The module decides, the adapter carries out.** Which processor gets a job,
whether a failed job is retried and after how long, the events, the logs, the
branch of each job: all in `QueueWorker`, identical on every broker. An
adapter has four methods and, for each delivery, one of three outcomes to
perform: `ack`, `retry(delay)`, `reject(error)`.

- **Retries are decided here** (`retry` of the queue: `attempts`, `delay`,
  `multiplier`) and **performed by the broker** (`delivery.retry(delay)`).
  Decided here, because each broker's own retry options mean something
  different, and an application must not change behaviour with its adapter.
  Performed there — rather than by sending a new job and acknowledging the
  old one, which only needs `send` — so that a broker that keeps a history
  shows one job with its attempts, not a "completed" job per failure.
- **`attempt` and `id` come from the adapter**, the same id at each attempt.
  How the count survives a redelivery is the broker's business (a counter of
  BullMQ, a header in AMQP).
- **A new need of the queue is met in `QueueWorker`, not by a new duty of the
  adapters**: every duty is paid once per adapter, and is one more thing each
  can get subtly wrong.
- **An adapter connects to nothing before it is used**: its service is built
  whenever the manager is, in every process.

## Rules that are easy to break

- **A queue is declared in the configuration before it is used.**
  `QueueManager.get()` and a processor's `getQueueName()` both fail on an
  unknown name: a typo would otherwise send jobs nothing reads, or wait for
  jobs nothing sends.
- **One processor per job name per queue**, plus at most one without names
  that takes the rest. Checked when the worker starts, before anything is
  consumed (`DuplicateJobProcessorError`). It replaces the `switch` on the job
  name: a new kind of job is a new service.
- **The adapter is always told what became of a job.** `handle()` never
  rejects; a listener of `FAILED` that throws is logged and the decision of
  the configuration applies. Only the adapter failing to perform an outcome
  leaves a job unanswered (`Job outcome not delivered`): the broker then
  redelivers it when it gives the worker up.
- **Not retried**: `UnrecoverableJobError` (the processor says so) and
  `UnknownJobError` (no processor takes the name — another attempt changes
  nothing).
- **A listener of `PRE_PROCESS` or `POST_PROCESS` that throws fails the
  job**, even when the processor succeeded: they are part of processing it.
- **Data is JSON.** Every adapter serializes; the memory one does too
  (`JSON.stringify` on `send`), so that a `Date` is a string in development
  as it will be in production.
- **Jobs are delivered at least once.** Nothing here makes a processor
  idempotent; the README says it.

## Shutdown

`QueueManager.close()` closes the adapter once, if it was ever selected. The
module calls it on the `POST_TERMINATE` event of the process manager, **for
every process**: a web server that sent jobs releases its connections the
same way as a worker, and `WorkProcess.terminate()` has nothing of its own to
close. `adapter.close()` waits for the deliveries in progress, which is what
makes `SIGTERM` graceful.

`WorkProcess` keeps a timer while it runs: with the memory adapter nothing
else holds Node.js open, and the process would end as soon as it started.

`WorkProcess` depends on `QueueWorker`, hence on every processor: they are
built for every `alliage-scripts run`, as the controllers are for the web
process.

## Going native

A generic queue flattens the brokers; three doors keep each one reachable
(the README shows them):

1. `SendOptions.native` → `AdapterSendOptions.native`: broker options for one
   job, opaque to the module (and writable on `PRE_SEND`);
2. `Job.native` ← `Delivery.native`: the broker's own object for a job being
   processed;
3. the adapter service itself, injected by class, exposes what it holds
   (`getQueue()`…), and emits its own writable events before it creates
   something.

They are typed `unknown` here; each adapter exports the types.

## The memory adapter

In-process only: a job reaches a worker **of the process that sent it**, and
is lost with it. It is the reference implementation of the contract and what
the unit tests and the scenario use; the default configuration says in a
comment what it cannot do. Delivery always goes through a timer, so that
`send` never runs a handler synchronously. Rejected jobs are kept in a list
(`getRejectedJobs()`), its "native" way of keeping what failed.

## Conformance cases

`src/conformance.ts`, imported by path
(`@alliage/queue/dist/conformance.js`), not re-exported by the entry point:
an application never loads it. Each case (`name`, `run(createAdapter,
timeout?)`) uses queues of its own (random names) so that it can run against
a shared broker, and only needs `assert`.

- An adapter runs them **against its real broker**, in its integration
  tests: a mocked client proves nothing about delays and redeliveries.
- The suite's own tests run it against the memory adapter and against
  adapters with **one mistake each**; a new case comes with the mistake it
  catches.
- A case that fails must still let the adapter close (`gate.open()` in a
  `finally`): `close()` waits for the handlers in progress.

## Logs

Scope `queue` (`Worker started` at `info`), and `queue.job` for one record per
attempt — `Job completed` (`info`), `Job failed, to be retried` (`warn`),
`Job failed` (`error`) — the access log of the worker, as `webserver.request`
is the web server's. Each job runs in a `fork()` with `jobId` bound. Never
the data of a job.

## Tests

- Unit: the worker against the memory adapter with fake timers.
- `packages/queue/integration-tests`: installation, a process that sends and
  works on jobs (routing, retries, rejection, logs), an adapter that is a
  service of the application, an undeclared queue, an unknown adapter.

## Related

- [modules/queue-adapters.md](/.agents/context/modules/queue-adapters.md)
- [modules/processes.md](/.agents/context/modules/processes.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/logging.md](/.agents/context/modules/logging.md)
