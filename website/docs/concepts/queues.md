---
sidebar_position: 12
title: Queues and background jobs
---

# Queues and background jobs

> **The question this page answers:** how do I do work that a request should not wait for: later, in the background, on another machine?

A user places an order. The confirmation email takes two seconds to send, and the mail server is sometimes down. Neither is a reason to make the user wait, or to fail the order.

The answer is as old as the problem: write down what must be done, answer the user, and let something else do it. What is written down is a **job**, where it waits is a **queue**, and what does it is a **worker**.

```text
 your web server                 a broker                  a worker
┌────────────────┐   job    ┌──────────────┐   job    ┌────────────────┐
│ OrderService   │ ───────▶ │ emails queue │ ───────▶ │ a processor    │
│ emails.send()  │          │              │          │ sends the mail │
└────────────────┘          └──────────────┘          └────────────────┘
   answers at once            keeps the job            retries if it fails
```

`@alliage/queue` brings the three, and like every module it is [yours to install or not](./philosophy.md).

```bash
yarn add @alliage/queue
yarn alliage-scripts install @alliage/queue
```

## Sending a job

Queues are declared in the configuration, so that a typo cannot send jobs where nothing reads them:

```yaml title="config/queue.yaml"
adapter: memory
queues:
  emails:
    concurrency: 5
    retry:
      attempts: 3
      delay: 1000
      multiplier: 2
```

A job is **declared once**: its queue, its name, and the shape of its data.

```typescript title="src/jobs.ts"
import { defineJob } from "@alliage/queue";
import { z } from "zod";

export const confirmation = defineJob({
  queue: "emails",
  name: "confirmation",
  data: z.object({ orderId: z.string(), placedAt: z.coerce.date() }),
});
```

A [service](./services.md) asks for the queue as a dependency, and sends:

```typescript title="src/services/order-service.ts"
import { Queue, queue } from "@alliage/queue";
import { Service } from "@alliage/service-loader";

import { confirmation } from "../jobs.js";

@Service("order_service", [queue("emails")])
export default class OrderService {
  constructor(private emails: Queue<"emails">) {}

  async place(order: Order) {
    // ... the order is saved
    await this.emails.send(confirmation, { orderId: order.id, placedAt: new Date() });
  }
}
```

The compiler checks the data against the declaration, and the module validates it before it leaves. Send an id rather than the whole order: the worker reads what it needs when it gets to it.

## Processing a job

On the other side, a **processor** is a service that extends `AbstractJobProcessor`. `@Process` gives one of its methods the jobs of a declaration:

```typescript title="src/processors/email-processor.ts"
import { instanceOf } from "@alliage/di";
import { AbstractJobProcessor, JobOf, Process } from "@alliage/queue";
import { Service } from "@alliage/service-loader";

import { confirmation } from "../jobs.js";

@Service("email_processor", [instanceOf(Mailer)])
export default class EmailProcessor extends AbstractJobProcessor {
  constructor(private mailer: Mailer) {
    super();
  }

  @Process(confirmation)
  async confirm(job: JobOf<typeof confirmation>) {
    // job.data.placedAt is a Date again: the schema read what JSON made of it
    await this.mailer.sendConfirmation(job.data.orderId, job.data.placedAt);
  }
}
```

The same declaration types both sides, as a [contract](./web.md#rest-apis-contracts) does for an endpoint: change the shape of the data, and what sends it and what processes it stop compiling together. And because a worker cannot trust what a broker holds, the data is validated again when the job is received; a job that does not match is set aside without being processed.

No list of processors exists anywhere: the worker asks the container for [all the services extending `AbstractJobProcessor`](./services.md#all-the-services-of-this-kind) and gives each job to the method that was declared for it. A new kind of job is a new method, not a new case in an existing one.

## Running the worker

The worker is a [process](./processes.md), like the web server:

```bash
yarn alliage:run:dev queue:work
```

It runs until it is stopped. When it receives the signal, it takes no new job, **finishes the ones in progress**, then exits: a deployment does not cut a job in two.

It is a separate process on purpose. Your web server and your workers do different work, and you will want to scale and restart one without the other.

## When a job fails

A processor that throws makes its job **fail**. The job gets another attempt after a delay, as many times as the `retry` of its queue allows: with the configuration above, at once, one second later, then two seconds after that. After the last attempt it is **rejected**, and set aside by the broker for you to look at.

One consequence is worth knowing before you write your first processor: **a job can be processed more than once**. A processor may fail after it did half of its work, and a worker may die in the middle of a job. Write processors that can run twice for the same job.

## The broker is an adapter

`@alliage/queue` does not talk to a broker. It defines what a queue is, and an **adapter** carries the jobs, exactly as [`@alliage/webserver` and its Express adapter](./web.md#why-separate-the-web-server-from-express):

| Adapter | Broker |
|---|---|
| `memory`, built in | none: the jobs stay in the process that sent them. For development and tests |
| `@alliage/queue-bullmq` | Redis, through BullMQ |
| `@alliage/queue-rabbitmq` | RabbitMQ |
| `@alliage/queue-nats` | NATS JetStream |

Installing an adapter changes one line of `config/queue.yaml`, and nothing in your code.

What makes that true is where the decisions are taken. Which processor gets a job, whether a failed job is retried and after how long, what is logged: all of it is decided by the queue module, the same way for every broker. An adapter only does three things with a job: acknowledge it, deliver it again later, or set it aside. And that contract is not a paragraph of documentation: it is a set of tests every adapter runs against its real broker.

## Going native

A queue that works with every broker only knows what every broker can do. Priorities, schedules, exchanges are not in it. Rather than hiding the broker, the module leaves three doors open:

- **when sending**, options of the broker itself: `send(confirmation, data, { native: { priority: 1 } })`;
- **when processing**, the broker's own object: `job.native` is the job of BullMQ, or the message of RabbitMQ;
- **anywhere else**, the adapter is a service: inject it, and ask it for the queue or the connection of the broker.

What you write through these doors only works with that broker. That is the trade: keep it where you need it.

## Changing what it does

As everywhere in Alliage, the behaviour is changed with [events](./events.md#events-that-can-be-changed):

| You want | Listen to |
|---|---|
| Something added to every job: a correlation id, who asked | `QueuePreSendEvent` |
| A transaction, a metric, a trace around every job | `QueueJobPreProcessEvent`, `QueueJobPostProcessEvent` |
| To decide case by case whether a failed job is retried, and when | `QueueJobFailedEvent` |
| An alert when a job is rejected | `QueueJobFailedEvent` |

## What it costs

- **Another process to run**, and for anything but development, a broker to operate.
- **At least once, not exactly once.** No queue can promise that a job runs exactly once: the processors have to tolerate running twice.
- **The common ground of the brokers is small.** The more you use the native doors, the less you can change broker.
- **The `memory` adapter shares nothing.** Jobs sent by your web server are not seen by a worker in another process: start the worker in the same process while developing, or install an adapter.

## What to remember

- A **job** is declared once with `defineJob`: a queue of `config/queue.yaml`, a name, and a schema of its data, which types and validates both sides.
- A **processor** is a service extending `AbstractJobProcessor`; `@Process` gives one of its methods the jobs of a declaration.
- The worker is the **`queue:work` process**; it finishes the jobs in progress before it stops.
- A failed job is **retried**, then **rejected**; a job can run **more than once**.
- The broker is an **adapter**; the behaviour is the queue module's, the same for all of them.

**Go further:** the README of [`@alliage/queue`](https://github.com/alliage-framework/framework/tree/beta/packages/queue#readme), and of the adapters for [BullMQ](https://github.com/alliage-framework/framework/tree/beta/packages/queue-bullmq#readme), [RabbitMQ](https://github.com/alliage-framework/framework/tree/beta/packages/queue-rabbitmq#readme) and [NATS](https://github.com/alliage-framework/framework/tree/beta/packages/queue-nats#readme).

Next: knowing what the application is doing once it runs.
