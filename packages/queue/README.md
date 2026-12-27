# Alliage Queue

Sends jobs to a message queue and processes them in the background: an email to send, a report to build, anything a request should not wait for. The broker is an adapter's business, so the code of your application is the same on BullMQ, RabbitMQ, NATS or in memory.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/config-loader](../config-loader)
- [@alliage/module-installer](../module-installer)
- [@alliage/logger](../logger)
- [@alliage/process-manager](../process-manager)

## Installation

```bash
# Using yarn
yarn add @alliage/queue

# Using npm
npm install @alliage/queue
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/queue
```

Otherwise, update your `alliage-modules.json` file by adding this to the bottom, and create [`config/queue.yaml`](#configuration):

```json
{
  // ... other modules
  "@alliage/queue": {
    "module": "@alliage/queue",
    "deps": [
      "@alliage/config-loader",
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/module-installer",
      "@alliage/logger",
      "@alliage/process-manager"
    ],
    "envs": []
  }
}
```

## Adapters

The module needs an adapter to carry the jobs:

| Adapter | Name | Broker |
|---|---|---|
| built in | `memory` | none: the jobs stay in the process that sent them |
| [@alliage/queue-bullmq](../queue-bullmq) | `bullmq` | Redis, through [BullMQ](https://docs.bullmq.io) |
| [@alliage/queue-rabbitmq](../queue-rabbitmq) | `rabbitmq` | [RabbitMQ](https://www.rabbitmq.com) |
| [@alliage/queue-nats](../queue-nats) | `nats` | [NATS JetStream](https://docs.nats.io/nats-concepts/jetstream) |

Installing an adapter's module makes it the `adapter` of `config/queue.yaml`. To write one, see [Writing an adapter](#writing-an-adapter).

**The `memory` adapter shares nothing between processes.** A job only reaches a worker started in the process that sent it, and is lost when that process stops. It is there for development and for tests: see [Processing in the same process](#processing-in-the-same-process).

## Configuration

`config/queue.yaml`:

```yaml
adapter: memory
queues:
  emails:
    concurrency: 5
    retry:
      attempts: 3
      delay: 1000
      multiplier: 2
  reports: {}
```

| Option | Default | |
|---|---|---|
| `adapter` | required | Name of the [adapter](#adapters). |
| `queues` | required | The queues of the application, by name. **A queue must be declared here before it is used.** |
| `queues.<name>.concurrency` | `1` | How many jobs of the queue a worker processes at the same time. |
| `queues.<name>.retry.attempts` | `3` | How many times a job is given to its processor before it is rejected. `1` for no retry. |
| `queues.<name>.retry.delay` | `1000` | How long a failed job waits for its second attempt, in milliseconds. |
| `queues.<name>.retry.multiplier` | `2` | What the delay is multiplied by after each of the following attempts. |

With the defaults, a job that keeps failing is tried three times: at once, one second later, then two seconds after that.

## Usage

### Declaring a job

A job is declared once: the queue it goes through, its name, and the shape of its data as a schema.

```ts
// src/jobs.ts
import { defineJob } from '@alliage/queue';
import { z } from 'zod';

export const confirmation = defineJob({
  queue: 'emails',
  name: 'confirmation',
  data: z.object({
    orderId: z.string(),
    placedAt: z.coerce.date(),
    copies: z.number().default(1),
  }),
});
```

What sends the job and what processes it are both typed from that declaration, and its data is validated on both sides. The examples use [Zod](https://zod.dev); any library that implements [Standard Schema](https://standardschema.dev) works, since that interface is all the module uses.

**The data travels as JSON.** Write the schema for what JSON gives back: a `Date` leaves as a string, so `z.coerce.date()` reads it where `z.date()` would refuse it — which the module tells you when the job is sent, not in the worker.

### Sending a job

A service asks for a queue of the configuration with the `queue(name)` dependency:

```ts
import { Queue, queue } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import { confirmation } from '../jobs.js';

@Service('order_service', [queue('emails')])
export default class OrderService {
  constructor(private emails: Queue<'emails'>) {}

  async place(order: Order) {
    // ...
    await this.emails.send(confirmation, { orderId: order.id, placedAt: new Date() });
  }
}
```

`send(job, data, options?)` returns the id of the job once the broker has it.

- **The compiler checks the data** against the definition: a missing property, a wrong type or a property the job does not have is a compile error. So is a job of another queue, when the queue is typed with its name (`Queue<'emails'>`).
- **The data is validated before it leaves**, as JSON will give it back: a job that its processor could not read fails here, with an `InvalidJobDataError` saying where it is wrong.
- **`options.delay`**: how long the job waits before it can be processed, in milliseconds.
- **`options.native`**: options of the broker itself, given to the adapter as they are ([Going native](#going-native)).

A queue that `config/queue.yaml` does not declare is an error when the service is built: a typo cannot send jobs where nothing will ever read them.

### Processing jobs

A processor is a service that extends `AbstractJobProcessor`. `@Process` gives one of its methods the jobs of a definition:

```ts
import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import { instanceOf } from '@alliage/di';
import { Service } from '@alliage/service-loader';

import { confirmation } from '../jobs.js';

@Service('email_processor', [instanceOf(Mailer)])
export default class EmailProcessor extends AbstractJobProcessor {
  constructor(private mailer: Mailer) {
    super();
  }

  @Process(confirmation)
  async confirm(job: JobOf<typeof confirmation>) {
    // A Date again, and the default of the schema: `job.data` is what the schema returned
    const { orderId, placedAt, copies } = job.data;
    await this.mailer.sendConfirmation(orderId, placedAt, copies);
  }
}
```

- **The method is checked against the definition**: one written for other data does not compile.
- **The data is validated when the job is received**, and the method gets what the schema returns: parsed, with its defaults. A job whose data does not match is [rejected at once](#when-a-job-fails) without being processed — whatever sent it, an older version of your application included.
- **A new kind of job is a new method**, here or in another processor: not a new case in a `switch`. A class can hold several, of several queues.
- What the method returns is given to the [`POST_PROCESS`](#events) event; what it throws makes the job [fail](#when-a-job-fails).

Two methods given the same jobs are refused when the worker starts, and so is a job of a queue that is not declared.

A job has:

| Property | |
|---|---|
| `id` | Given by the broker; the same at each attempt. |
| `name`, `data` | What was sent; the data as the schema returned it. |
| `attempt` | `1` the first time the job is processed. |
| `queue` | The name of its queue. |
| `native` | What the adapter got from the broker for this job ([Going native](#going-native)). |

### Jobs that nothing describes

Some jobs have no definition: the ones another system publishes, for example. They are sent and processed by name, and their data is `unknown`:

```ts
await this.emails.send('newsletter', { edition: 42 });
```

```ts
// The "newsletter" jobs of the queue
@Process({ queue: 'emails', name: 'newsletter' })
async sendNewsletter(job: Job) {}

// Every job of the queue that no other method names
@Process({ queue: 'emails' })
async sendOther(job: Job) {}
```

Nothing is validated for them: check what you read.

### Running the worker

```bash
# Every queue that has a processor
$(npm bin)/alliage-scripts run queue:work

# Some of them
$(npm bin)/alliage-scripts run queue:work emails,reports
```

The `queue:work` process starts processing and runs until it is stopped. On `SIGTERM` or `SIGINT` it takes no new job, **finishes the ones in progress**, then exits: give it the time when you deploy.

It is a process of its own, apart from your web server: both can be scaled and restarted without the other. Run as many as you need; a job goes to one of them.

### When a job fails

A job fails when its processor throws. It is then given another attempt, after a delay, as many times as the `retry` of its queue allows, and **rejected** after the last one. What a rejected job becomes is the broker's business — see your adapter: BullMQ keeps it in its failed jobs, RabbitMQ in a queue of its own, NATS on a subject of its own.

- Throw an `UnrecoverableJobError` for a job that another attempt will not fix (an address that does not exist): it is rejected at once.
- A job whose data does not match its definition, and a job whose name no method takes, are rejected at once too.
- **A job can be processed more than once**: when its processor fails after it did part of the work, or when a worker dies in the middle of it. Write processors that can run twice for the same job.

To decide case by case, listen to the [`FAILED`](#queuejobfailedevent) event.

### Processing in the same process

With the `memory` adapter, or to keep a small application in one process, start the worker where the jobs are sent. `QueueWorker` is a service:

```ts
import { instanceOf } from '@alliage/di';
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { QueueWorker } from '@alliage/queue';
import { AdapterServerStartedEvent } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('embedded_worker', [instanceOf(QueueWorker)])
export default class EmbeddedWorker extends AbstractEventsListener {
  constructor(private worker: QueueWorker) {
    super();
  }

  getEventHandlers() {
    return [on(AdapterServerStartedEvent, this.handleServerStarted)];
  }

  // The web server also processes the jobs
  handleServerStarted = () => this.worker.start();
}
```

## Going native

The module only knows what every broker can do: a name, data, a delay, attempts, a concurrency. For what your broker alone offers — priorities, schedules, a dashboard — nothing is hidden from you:

- **When sending**, `options.native` is given to the adapter as it is:

  ```ts
  await this.emails.send(confirmation, data, { native: { priority: 1 } });
  ```

- **When processing**, `job.native` is what the broker delivered (the job of BullMQ, the message of RabbitMQ). The second type argument of `JobOf` says which:

  ```ts
  @Process(confirmation)
  async confirm(job: JobOf<typeof confirmation, BullMQJob>) {
    await job.native.updateProgress(50);
  }
  ```

- **Anywhere else**, the adapter is a service that gives access to what it holds: inject it by its class (`instanceOf(BullMQQueueAdapter)`) and ask it for the queue or the connection of the broker.

Each adapter documents what it takes and what it gives. What you write this way only works with that adapter: keep it where it is needed.

## Events

| Event | Name | |
|---|---|---|
| `QueuePreSendEvent` | `@queue/QUEUE_EVENTS/PRE_SEND` | A job is about to be sent. |
| `QueuePostSendEvent` | `@queue/QUEUE_EVENTS/POST_SEND` | The broker has the job. |
| `QueueWorkerPreStartEvent` | `@queue/WORKER_EVENTS/PRE_START` | A queue is about to be consumed. |
| `QueueWorkerPostStartEvent` | `@queue/WORKER_EVENTS/POST_START` | A queue is consumed. |
| `QueueJobPreProcessEvent` | `@queue/JOB_EVENTS/PRE_PROCESS` | A job is about to be given to its processor. |
| `QueueJobPostProcessEvent` | `@queue/JOB_EVENTS/POST_PROCESS` | The processor is done with the job. |
| `QueueJobFailedEvent` | `@queue/JOB_EVENTS/FAILED` | The job failed. |

#### QueuePreSendEvent

- `getQueue(): string`, `getName(): string`
- `getData(): unknown` / `setData(data): this` - To add something to every job: a correlation id, the user who asked. The data of a job of a definition is validated as the listeners left it
- `getDelay(): number` / `setDelay(delay: number): this`
- `getNative(): unknown` / `setNative(native): this` - The options of the broker

#### QueuePostSendEvent

- `getQueue()`, `getId()`, `getName()`, `getData()`, `getDelay()`

#### QueueWorkerPreStartEvent, QueueWorkerPostStartEvent

- `getQueue(): string`
- `getConcurrency(): number` / `setConcurrency(concurrency: number): this` (on `PRE_START`)

#### QueueJobPreProcessEvent, QueueJobPostProcessEvent

- `getJob(): Job` - With its data as the schema of its definition returned it
- `getProcessor(): AbstractJobProcessor` - The processor whose method is given the job
- `getResult(): unknown` (on `POST_PROCESS`) - What the method returned

A listener of these two that throws makes the job fail.

#### QueueJobFailedEvent

- `getJob(): Job`, `getError(): Error`
- `getRetry(): boolean` / `setRetry(retry: boolean): this` - Whether the job gets another attempt
- `getDelay(): number` / `setDelay(delay: number): this` - How long it waits for it

```ts
handleFailed = (event: QueueJobFailedEvent) => {
  // The provider says when to come back
  if (event.getError() instanceof RateLimitedError) {
    event.setRetry(true).setDelay(event.getError().retryAfter);
  }
};
```

## Logs

Under the `queue` scope:

| Level | Message | Fields |
|---|---|---|
| `info` | `Worker started` | `queue`, `concurrency`, `adapter` |
| `warn` | `No job processor: there is nothing to work on` | |
| `debug` | `Queue adapter selected`, `Queue adapter closed` | `adapter` |

Under the `queue.job` scope, one record for each attempt of a job, with `jobId`, `queue`, `name`, `attempt` and `durationMs`:

| Level | Message | |
|---|---|---|
| `info` | `Job completed` | |
| `warn` | `Job failed, to be retried` | with the `error` and `delayMs` |
| `error` | `Job failed` | with the `error`: the job is rejected |
| `error` | `Job outcome not delivered` | the broker could not be told what became of the job |

Each job is processed in a [branch](../di#branches) of its own with its `jobId` bound to the logger: everything your services log while a job is processed carries it. The data of a job is never logged.

## Writing an adapter

An adapter is a service that extends `AbstractQueueAdapter`; the one whose `getName()` is the `adapter` of the configuration is used.

```ts
import { AbstractQueueAdapter, AdapterSendOptions, ConsumeOptions, DeliveryHandler, JobPayload } from '@alliage/queue';

export class MyAdapter extends AbstractQueueAdapter {
  getName() {
    return 'my-broker';
  }

  async send(queue: string, job: JobPayload, { delay, native }: AdapterSendOptions) {
    // Gives the job to the broker and returns its id
  }

  async consume(queue: string, { concurrency }: ConsumeOptions, handle: DeliveryHandler) {
    // Starts giving the jobs of the queue to `handle`
  }

  async close() {
    // Stops delivering, waits for the handlers in progress, closes the connections
  }
}
```

`handle` receives a **delivery**: the job (`id`, `name`, `data`, `attempt`), what the broker gave for it (`native`), and three functions. The module calls exactly one of them before `handle` returns:

| | The adapter must |
|---|---|
| `ack()` | never deliver the job again |
| `retry(delay)` | deliver it again, not before `delay` milliseconds, with the same id and the next `attempt` |
| `reject(error)` | never deliver it again, and keep it wherever the broker keeps what failed |

An adapter decides nothing else. Which processor gets a job, whether it is retried and when, the events and the logs are the module's, the same with every broker. And it must not connect to anything before it is used.

What the contract means exactly is written as tests. `adapterConformanceCases` runs them against your adapter, on a real broker:

```ts
import { adapterConformanceCases } from '@alliage/queue/dist/conformance.js';

it.each(adapterConformanceCases)('$name', ({ run }) => run(() => new MyAdapter(options)));
```
