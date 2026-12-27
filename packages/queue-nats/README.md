# Alliage Queue NATS

The [NATS JetStream](https://docs.nats.io/nats-concepts/jetstream) adapter of [@alliage/queue](../queue): the jobs are messages of a stream, and any number of processes can send and work on them.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/config-loader](../config-loader)
- [@alliage/module-installer](../module-installer)
- [@alliage/logger](../logger)
- [@alliage/queue](../queue)

## Installation

The NATS client is installed next to the module: your application uses the same copy as the adapter, which is what lets you [go native](#going-native).

```bash
# Using yarn
yarn add @alliage/queue-nats @nats-io/transport-node @nats-io/jetstream

# Using npm
npm install @alliage/queue-nats @nats-io/transport-node @nats-io/jetstream
```

The server must run with JetStream enabled (`nats-server -js`).

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/queue-nats
```

It creates `config/queue-nats.yaml` and sets `adapter: nats` in `config/queue.yaml`, after asking when another adapter is there.

Otherwise, update your `alliage-modules.json` file by adding this to the bottom, create [`config/queue-nats.yaml`](#configuration) and set the `adapter` of `config/queue.yaml` yourself:

```json
{
  // ... other modules
  "@alliage/queue-nats": {
    "module": "@alliage/queue-nats",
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

`config/queue-nats.yaml`:

```yaml
servers: "$(NATS_URL?nats://localhost:4222)"
stream: ALLIAGE_QUEUES
subjectPrefix: alliage.queue
```

| Option | Default | |
|---|---|---|
| `servers` | required | Where the servers are: a URL, or several separated by commas. |
| `stream` | required | Name of the stream the jobs of every queue are kept in. The adapter creates it when it does not exist, and uses it as it is when it does. |
| `subjectPrefix` | required | What the subject of a queue starts with: the jobs of `emails` are published on `<subjectPrefix>.emails`. |
| `ackWait` | `30000` | How long the server waits for a job in progress before it gives it to another worker, in milliseconds: how fast the job of a worker that died is taken over. The adapter tells the server regularly that a job is still in progress, so a long job is not delivered twice. |
| `connectionOptions` | | The [connection options](https://github.com/nats-io/nats.js) of the NATS client, given to it as they are: credentials, TLS… |

A lost connection is opened again by the client, as many times as it takes, and the workers go on. When no server can be reached at all, the first job fails at once.

## What the queue module's notions become

| @alliage/queue | NATS JetStream |
|---|---|
| The queues of `config/queue.yaml` | The subjects `<subjectPrefix>.<queue>` of one stream, which removes a message once it is acknowledged (work queue retention) |
| A job | A message: its `Job-Id` header is the id of the job, `Job-Name` its name, `Job-Attempt` its attempt, its payload the data in JSON |
| The workers of a queue | One durable consumer per queue, shared by every worker: a job goes to one of them |
| The `concurrency` of a queue | How many jobs a worker asks the server for at the same time |
| A delayed job | A message with a `Job-Not-Before` header: a worker that receives it earlier gives it back to the server for the time left |
| A job that is retried | The same message, published again with the next `Job-Attempt`, then acknowledged |
| A job that is rejected | The same message, moved to the subject `<subjectPrefix>.<queue>.failed` with the reason in its `Job-Error` header |

- **Nothing consumes `<queue>.failed`**: the messages stay in the stream until you read them, to look at what went wrong or send a job again.
- **Anything can publish a job**: a message with a JSON payload published on the subject of a queue is one. Its `Job-Name` header chooses the method that processes it; without one, it goes to the method that names no job. Its data is validated like any other when its name is the one of a definition.
- A queue name becomes part of a subject: keep to letters, digits, `-`, `_` and `.`.
- Stopping a worker takes up to a second longer than its jobs: the time for its last request to the server to end.

## Going native

Everything NATS offers stays within reach.

**Publish options**, as the `native` option of `send`. They are typed by `NatsSendOptions`: the [publish options of JetStream](https://github.com/nats-io/nats.js/tree/main/jetstream), with the headers as a plain object.

```ts
import { NatsSendOptions } from '@alliage/queue-nats';

// The server keeps one message per id for a while: sending the same order twice makes one job
const native: NatsSendOptions = { msgID: `confirmation-${order.id}`, headers: { Tenant: 'acme' } };
await this.emails.send(confirmation, { orderId: order.id }, { native });
```

The headers follow the message when it is retried.

**The message of JetStream**, as the `native` of the job a processor receives:

```ts
import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import type { JsMsg } from '@nats-io/jetstream';

export default class EmailProcessor extends AbstractJobProcessor {
  @Process(confirmation)
  async confirm(job: JobOf<typeof confirmation, JsMsg>) {
    const tenant = job.native.headers?.get('Tenant');
    // ...
  }
}
```

**The connection of the NATS client**, from the adapter, which is a service — for other subjects, other streams, key-value stores:

```ts
import { instanceOf } from '@alliage/di';
import { NatsQueueAdapter } from '@alliage/queue-nats';
import { Service } from '@alliage/service-loader';

@Service('order_notifier', [instanceOf(NatsQueueAdapter)])
export default class OrderNotifier {
  constructor(private nats: NatsQueueAdapter) {}

  // Plain NATS, next to the jobs: whoever listens right now gets it
  async notify(order: Order) {
    (await this.nats.getConnection()).publish('orders.placed', JSON.stringify({ id: order.id }));
  }
}
```

`getSubject(queue)` gives the subject of a queue.

**What the stream and the consumers are created with**, in two events:

| Event | Name | |
|---|---|---|
| `NatsStreamPreCreateEvent` | `@queue-nats/STREAM_EVENTS/PRE_CREATE` | The stream does not exist and is about to be created. |
| `NatsConsumerPreCreateEvent` | `@queue-nats/CONSUMER_EVENTS/PRE_CREATE` | The consumer of a queue is about to be created; it has `getQueue()`. |

Both have `getConfig()` and `setConfig(config)`, the configuration JetStream is given. A replicated stream, for a cluster:

```ts
handleStreamPreCreate = (event: NatsStreamPreCreateEvent) => {
  event.setConfig({ ...event.getConfig(), num_replicas: 3 });
};
```

## Logs

Under the `queue-nats` scope:

| Level | Message | |
|---|---|---|
| `error` | `NATS job request failed` | with the `queue` and the `error`: the server did not answer a worker, which asks again a second later |
| `error` | `NATS message rejected: its payload is not JSON` | with the `queue` and the `jobId`: something else published it |

The jobs themselves are logged by [@alliage/queue](../queue#logs).
