# Alliage Queue RabbitMQ

The [RabbitMQ](https://www.rabbitmq.com) adapter of [@alliage/queue](../queue): the jobs are messages of durable queues, and any number of processes can send and work on them.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/config-loader](../config-loader)
- [@alliage/module-installer](../module-installer)
- [@alliage/logger](../logger)
- [@alliage/queue](../queue)

## Installation

The client, [amqplib](https://amqp-node.github.io/amqplib/), is installed next to the module: your application uses the same copy as the adapter, which is what lets you [go native](#going-native).

```bash
# Using yarn
yarn add @alliage/queue-rabbitmq amqplib

# Using npm
npm install @alliage/queue-rabbitmq amqplib
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/queue-rabbitmq
```

It creates `config/queue-rabbitmq.yaml` and sets `adapter: rabbitmq` in `config/queue.yaml`, after asking when another adapter is there.

Otherwise, update your `alliage-modules.json` file by adding this to the bottom, create [`config/queue-rabbitmq.yaml`](#configuration) and set the `adapter` of `config/queue.yaml` yourself:

```json
{
  // ... other modules
  "@alliage/queue-rabbitmq": {
    "module": "@alliage/queue-rabbitmq",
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

Nothing changes in your code: queues, processors and the `queue:work` process are those of [@alliage/queue](../queue). No plugin of RabbitMQ is needed.

## Configuration

`config/queue-rabbitmq.yaml`:

```yaml
url: "$(AMQP_URL?amqp://guest:guest@localhost:5672)"
```

| Option | |
|---|---|
| `url` | Where the broker is: `amqp://user:password@host:5672/vhost`, or `amqps://` for TLS. Required. |
| `socketOptions` | The socket options of amqplib, given to it as they are: certificates, timeouts… |
| `recovery` | The [recovery options](https://github.com/amqp-node/amqplib#opt-in-recovery) of amqplib, given to it as they are: the delays between two attempts to open the connection again. |

**A lost connection is opened again by itself**, and the worker consumes again: a broker that restarts does not stop your workers. A job that was being processed at that moment is delivered again by the broker. The first connection is different: when the broker cannot be reached at all, the first job fails at once rather than waiting — set `recovery.initialMaxRetries` to change that.

## What the queue module's notions become

| @alliage/queue | RabbitMQ |
|---|---|
| A queue of `config/queue.yaml` | A durable queue of the same name, on the default exchange |
| A job | A persistent message: its `messageId` is the id of the job, its `type` the name, its body the data in JSON |
| The `attempt` of a job | The `x-attempt` header of the message |
| The `concurrency` of a queue | The prefetch of the channel that consumes it |
| A delayed job | A message that waits in `<queue>.delay.<milliseconds>`, a queue nothing consumes whose messages expire into the queue they are for |
| A job that is retried | The same message, published again to wait with the next `x-attempt`, then acknowledged |
| A job that is rejected | The same message, moved to the durable queue `<queue>.failed` with the reason in its `x-error` header |

- **The queues are declared by the adapter**, the first time each one is used. One that already exists must have been declared the same way: RabbitMQ refuses a queue declared twice with different arguments. See [the `PRE_ASSERT` event](#going-native) to declare yours differently.
- **Nothing empties `<queue>.failed`.** It is where you look at what went wrong, and from where you send a job again once the cause is fixed.
- The queues of delayed jobs are deleted by the broker a minute after they were last used.
- **Anything can publish a job**: a message with a JSON body sent to the queue is one, whatever published it. Its `type` chooses the method that processes it; without one, it goes to the method that names no job. Its data is validated like any other when its `type` is the name of a definition.

## Going native

Everything RabbitMQ offers stays within reach.

**Publish options**, as the `native` option of `send`. They are typed by `RabbitMQSendOptions`:

```ts
import { RabbitMQSendOptions } from '@alliage/queue-rabbitmq';

const native: RabbitMQSendOptions = { correlationId: order.id, headers: { tenant: 'acme' } };
await this.emails.send(confirmation, { orderId: order.id }, { native });
```

All the [publish options of amqplib](https://amqp-node.github.io/amqplib/channel_api.html#channel_publish) but those that say which job the message is (`messageId`, `type`, `contentType`) and `persistent`. They follow the message when it is retried.

**The message of amqplib**, as the `native` of the job a processor receives:

```ts
import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import type { ConsumeMessage } from 'amqplib';

export default class EmailProcessor extends AbstractJobProcessor {
  @Process(confirmation)
  async confirm(job: JobOf<typeof confirmation, ConsumeMessage>) {
    const { correlationId, headers } = job.native.properties;
    // ...
  }
}
```

**The connection of amqplib**, from the adapter, which is a service — for exchanges, bindings, anything of the broker:

```ts
import { instanceOf } from '@alliage/di';
import { RabbitMQQueueAdapter } from '@alliage/queue-rabbitmq';
import { Service } from '@alliage/service-loader';

@Service('order_events', [instanceOf(RabbitMQQueueAdapter)])
export default class OrderEvents {
  constructor(private rabbitmq: RabbitMQQueueAdapter) {}

  // The "orders" queue also receives what another system publishes on a topic exchange
  async bind() {
    const channel = await (await this.rabbitmq.getConnection()).createChannel();
    await channel.assertExchange('shop', 'topic', { durable: true });
    await channel.bindQueue('orders', 'shop', 'order.*');
    await channel.close();
  }
}
```

`getConnection()` gives the connection as it is now. It is replaced when it is opened again: ask for it when you need it rather than keeping a channel.

**The options a queue is declared with**, in an event:

| Event | Name |
|---|---|
| `RabbitMQQueuePreAssertEvent` | `@queue-rabbitmq/QUEUE_EVENTS/PRE_ASSERT` |

It has `getQueue(): string`, `getOptions()` and `setOptions(options)` — the [options of `assertQueue`](https://amqp-node.github.io/amqplib/channel_api.html#channel_assertQueue). A quorum queue, for a cluster:

```ts
handleQueuePreAssert = (event: RabbitMQQueuePreAssertEvent) => {
  event.setOptions({ ...event.getOptions(), arguments: { 'x-queue-type': 'quorum' } });
};
```

## Logs

Under the `queue-rabbitmq` scope:

| Level | Message | |
|---|---|---|
| `warn` | `RabbitMQ connection lost, to be opened again` | with the `error` |
| `error` | `RabbitMQ connection error` | with the `error` |
| `error` | `RabbitMQ message rejected: its body is not JSON` | with the `queue` and the `jobId`: something else published it |

The jobs themselves are logged by [@alliage/queue](../queue#logs).
