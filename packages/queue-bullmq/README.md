# Alliage Queue BullMQ

The [BullMQ](https://docs.bullmq.io) adapter of [@alliage/queue](../queue): the jobs go through Redis, and any number of processes can send and work on them.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/config-loader](../config-loader)
- [@alliage/module-installer](../module-installer)
- [@alliage/logger](../logger)
- [@alliage/queue](../queue)

## Installation

BullMQ and a Redis client are installed next to the module: your application uses the same copy as the adapter, which is what lets you [go native](#going-native).

```bash
# Using yarn
yarn add @alliage/queue-bullmq bullmq ioredis

# Using npm
npm install @alliage/queue-bullmq bullmq ioredis
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/queue-bullmq
```

It creates `config/queue-bullmq.yaml` and sets `adapter: bullmq` in `config/queue.yaml`, after asking when another adapter is there.

Otherwise, update your `alliage-modules.json` file by adding this to the bottom, create [`config/queue-bullmq.yaml`](#configuration) and set the `adapter` of `config/queue.yaml` yourself:

```json
{
  // ... other modules
  "@alliage/queue-bullmq": {
    "module": "@alliage/queue-bullmq",
    "deps": [
      "@alliage/config-loader",
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/module-installer",
      "@alliage/logger",
      "@alliage/queue"
    ],
    "envs": []
  }
}
```

Nothing changes in your code: queues, processors and the `queue:work` process are those of [@alliage/queue](../queue).

## Configuration

`config/queue-bullmq.yaml`:

```yaml
connection:
  url: "$(REDIS_URL?redis://localhost:6379)"
defaultJobOptions:
  removeOnComplete: 1000
  removeOnFail: 5000
```

| Option | |
|---|---|
| `connection` | How to reach Redis: the [connection options of BullMQ](https://docs.bullmq.io/guide/connections) (`url`, or `host`, `port`, `password`, `tls`…). Required. |
| `prefix` | What the keys of BullMQ start with in Redis: `bull` without it. Give each application of a shared Redis its own. |
| `defaultJobOptions` | The [job options of BullMQ](https://docs.bullmq.io/guide/jobs) every job is added with. The default file keeps the last 1000 completed jobs and the last 5000 failed ones: without it, BullMQ keeps them all. |
| `workerOptions` | The [worker options of BullMQ](https://docs.bullmq.io/guide/workers) every worker is created with: a rate limit, a lock duration… |

These options are BullMQ's own and are given to it as they are.

## What the queue module's notions become

| @alliage/queue | BullMQ |
|---|---|
| A queue of `config/queue.yaml` | A queue of the same name |
| `send(name, data, { delay })` | `queue.add(name, data, { delay })` |
| The `concurrency` of a queue | The `concurrency` of its worker |
| A job that is retried | The same job, moved back to the delayed ones: it keeps its id and its history |
| A job that is rejected | A failed job, kept in the failed set of the queue, where a dashboard shows it and can retry it |
| The `id` of a job | The id BullMQ gave it |

**The retries are the queue module's**: the `retry` of `config/queue.yaml` says how many attempts a job has and how long it waits. BullMQ is told never to retry by itself, so its `attempts` and `backoff` options are ignored.

## Going native

Everything BullMQ offers stays within reach.

**Job options**, as the `native` option of `send`. They are typed by `BullMQSendOptions`:

```ts
import { BullMQSendOptions } from '@alliage/queue-bullmq';

const native: BullMQSendOptions = { priority: 1, jobId: `invoice-${invoice.id}` };
await this.invoices.send(generateInvoice, { invoiceId: invoice.id }, { native });
```

All of them but `delay`, `attempts` and `backoff`, which are the queue module's.

**The job of BullMQ**, as the `native` of the job a processor receives:

```ts
import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import type { Job as BullMQJob } from 'bullmq';

export default class ReportProcessor extends AbstractJobProcessor {
  @Process(monthlyReport)
  async build(job: JobOf<typeof monthlyReport, BullMQJob>) {
    await job.native.updateProgress(10);
    await job.native.log('Reading the orders');
    // ...
  }
}
```

**The queue and the worker of BullMQ**, from the adapter, which is a service:

```ts
import { instanceOf } from '@alliage/di';
import { BullMQQueueAdapter } from '@alliage/queue-bullmq';
import { Service } from '@alliage/service-loader';

@Service('report_scheduler', [instanceOf(BullMQQueueAdapter)])
export default class ReportScheduler {
  constructor(private bullmq: BullMQQueueAdapter) {}

  async schedule() {
    const queue = await this.bullmq.getQueue('reports');
    // Every day at 6: a job scheduler of BullMQ. The method that processes "daily" is an ordinary one
    await queue.upsertJobScheduler('daily-report', { pattern: '0 6 * * *' }, { name: 'daily' });
  }
}
```

- `getQueue(name)` gives the `Queue` of BullMQ behind a queue: schedulers, counts, pausing, cleaning, what a dashboard needs.
- `getWorker(name)` gives the `Worker` of BullMQ that consumes a queue in this process, once the worker is started.

**The options a queue or a worker is created with**, in two events:

| Event | Name |
|---|---|
| `BullMQQueuePreCreateEvent` | `@queue-bullmq/QUEUE_EVENTS/PRE_CREATE` |
| `BullMQWorkerPreCreateEvent` | `@queue-bullmq/WORKER_EVENTS/PRE_CREATE` |

Both have `getQueue(): string`, `getOptions()` and `setOptions(options)`. A rate limit for one queue only:

```ts
handleWorkerPreCreate = (event: BullMQWorkerPreCreateEvent) => {
  if (event.getQueue() === 'emails') {
    event.setOptions({ ...event.getOptions(), limiter: { max: 100, duration: 60000 } });
  }
};
```

## Logs

Under the `queue-bullmq` scope: `BullMQ worker error` (`error`, with the `queue` and the `error`) for what goes wrong with a worker outside a job, a lost connection for example. The jobs themselves are logged by [@alliage/queue](../queue#logs).
