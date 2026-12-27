import { randomUUID } from 'crypto';

import { EventManager } from '@alliage/lifecycle';
import { Logger } from '@alliage/logger';
import {
  AbstractQueueAdapter,
  AdapterSendOptions,
  ConsumeOptions,
  DeliveryHandler,
  JobPayload,
} from '@alliage/queue';
import {
  Channel,
  ChannelModel,
  ConfirmChannel,
  ConsumeMessage,
  Options,
  RecoveringChannelModel,
  connect,
} from 'amqplib';

import { Config } from './config.js';
import { RabbitMQQueuePreAssertEvent } from './events.js';

export const RABBITMQ_ADAPTER_NAME = 'rabbitmq';

/**
 * The header a message carries its attempt in, and the one a rejected message carries the
 * reason in
 */
export const ATTEMPT_HEADER = 'x-attempt';
export const ERROR_HEADER = 'x-error';

// How long a queue of delayed messages outlives its last use, in milliseconds
const DELAY_QUEUE_EXPIRY = 60000;

/**
 * What a job can be sent with as `native` options: the publish options of amqplib, but for
 * what says which job the message is
 */
export type RabbitMQSendOptions = Omit<
  Options.Publish,
  'messageId' | 'type' | 'contentType' | 'persistent' | 'deliveryMode'
>;

interface Consumer extends ConsumeOptions {
  queue: string;
  handle: DeliveryHandler;
  channel?: Channel;
  tag?: string;
}

/**
 * Carries the jobs through RabbitMQ. A job is a persistent message of a durable queue: its
 * id is the `messageId`, its name the `type`, its data the JSON body. A delivery has the
 * message of amqplib as `native`.
 */
export class RabbitMQQueueAdapter extends AbstractQueueAdapter {
  private connecting?: Promise<RecoveringChannelModel>;

  // What the current connection gives: replaced each time it is opened again
  private model?: ChannelModel;

  private publisher?: ConfirmChannel;

  private asserted = new Map<string, Promise<unknown>>();

  private consumers = new Map<string, Consumer>();

  private inProgress = new Set<Promise<void>>();

  constructor(
    private config: Config,
    private eventManager: EventManager,
    private log: Logger,
  ) {
    super();
  }

  getName() {
    return RABBITMQ_ADAPTER_NAME;
  }

  /**
   * The connection of amqplib, for what only RabbitMQ offers: exchanges, bindings, other
   * queues... It is opened again by itself when it is lost: take what you need from it when
   * you need it rather than keeping a channel
   */
  async getConnection() {
    await this.connect();
    return this.model as ChannelModel;
  }

  async send(queue: string, job: JobPayload, { delay, native }: AdapterSendOptions) {
    const options = native as RabbitMQSendOptions | undefined;
    const id = randomUUID();
    await this.connect();
    await this.assertQueue(queue);
    await this.publish(queue, delay, Buffer.from(JSON.stringify(job.data)), {
      ...options,
      messageId: id,
      type: job.name,
      contentType: 'application/json',
      headers: { ...options?.headers, [ATTEMPT_HEADER]: 1 },
    });
    return id;
  }

  async consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
    const consumer: Consumer = { ...options, queue, handle };
    await this.connect();
    // Known from now on: it is what consumes again when the connection is opened again
    this.consumers.set(queue, consumer);
    await this.startConsuming(consumer);
  }

  async close() {
    if (!this.connecting) {
      return;
    }
    const consumers = [...this.consumers.values()];
    // Forgotten first: a connection that is opened again meanwhile must not consume anymore
    this.consumers.clear();
    await Promise.all(
      consumers.map(async ({ channel, tag }) => {
        try {
          await channel?.cancel(tag as string);
        } catch {
          // The channel went with a connection that was lost: nothing is delivered on it
        }
      }),
    );
    await Promise.all(this.inProgress);
    await (await this.connecting).close();
  }

  private connect() {
    if (!this.connecting) {
      this.connecting = (async () => {
        const connection = await connect(this.config.url, {
          ...this.config.socketOptions,
          recovery: {
            // An unreachable broker fails the first job, instead of making it wait for ever
            initialMaxRetries: 0,
            ...this.config.recovery,
            setup: (model: ChannelModel) => this.setup(model),
            // To listen before the first error, which would be an uncaught one
            waitForConnect: false,
          },
        });
        connection.on('error', (error) => this.log.error('RabbitMQ connection error', { error }));
        connection.on('disconnect', (error) =>
          this.log.warn('RabbitMQ connection lost, to be opened again', { error }),
        );
        return connection.waitForConnect();
      })();
      // A connection that could not be opened is tried again by the next job
      this.connecting.catch(() => {
        this.connecting = undefined;
      });
    }
    return this.connecting;
  }

  /**
   * Called by amqplib each time the connection is opened: nothing of the previous one is left
   */
  private async setup(model: ChannelModel) {
    this.asserted.clear();
    this.publisher = await model.createConfirmChannel();
    this.model = model;
    for (const consumer of this.consumers.values()) {
      await this.startConsuming(consumer);
    }
  }

  private async startConsuming(consumer: Consumer) {
    const { queue, concurrency, handle } = consumer;
    const channel = await (this.model as ChannelModel).createChannel();
    // No more unacknowledged messages than jobs the worker may have in progress
    await channel.prefetch(concurrency);
    await this.assertQueue(queue);
    const { consumerTag } = await channel.consume(queue, (message) => {
      // `null` when the broker cancels the consumer: the queue was deleted
      if (message) {
        const done: Promise<void> = this.deliver(queue, channel, message, handle).finally(() =>
          this.inProgress.delete(done),
        );
        this.inProgress.add(done);
      }
    });
    Object.assign(consumer, { channel, tag: consumerTag });
  }

  private async deliver(
    queue: string,
    channel: Channel,
    message: ConsumeMessage,
    handle: DeliveryHandler,
  ) {
    const { content, properties } = message;
    const attempt = Number(properties.headers?.[ATTEMPT_HEADER] ?? 1);
    // A message something else published may have none: it keeps the one it is given here
    const id: string = properties.messageId ?? randomUUID();
    // The same message, sent again with what changed: it is acknowledged once the broker has it
    const move = async (target: string, delay: number, headers: Record<string, unknown>) => {
      const { deliveryMode: _deliveryMode, ...kept } = Object.fromEntries(
        Object.entries(properties).filter(([, value]) => value !== undefined),
      );
      await this.publish(target, delay, content, {
        ...kept,
        messageId: id,
        headers: { ...properties.headers, ...headers },
      });
      channel.ack(message);
    };
    const reject = async (error: Error) => {
      // A queue of its own, where what failed waits to be looked at
      const failed = `${queue}.failed`;
      await this.assert(failed, { durable: true });
      await move(failed, 0, { [ERROR_HEADER]: error.message });
    };

    let data: unknown;
    try {
      data = JSON.parse(content.toString());
    } catch {
      // Not a job of the queue module, and nothing a processor could be given
      this.log.error('RabbitMQ message rejected: its body is not JSON', { queue, jobId: id });
      await reject(new Error('The body of the message is not JSON'));
      return;
    }

    await handle({
      job: { id, name: properties.type ?? '', data, attempt },
      native: message,
      ack: () => channel.ack(message),
      retry: (delay) => move(queue, delay, { [ATTEMPT_HEADER]: attempt + 1 }),
      reject,
    });
  }

  /**
   * Sends a message to a queue, at once or through a queue it waits in, and waits for the
   * broker to have it
   */
  private async publish(queue: string, delay: number, content: Buffer, options: Options.Publish) {
    let target = queue;
    if (delay > 0) {
      // RabbitMQ does not delay messages: they wait in a queue nothing consumes, whose
      // messages expire after the delay and are then sent to the queue they are for
      const ttl = Math.ceil(delay);
      target = `${queue}.delay.${ttl}`;
      // Declared each time: the broker deletes it when it has not been used for a while
      await (this.publisher as ConfirmChannel).assertQueue(target, {
        durable: true,
        arguments: {
          'x-message-ttl': ttl,
          'x-dead-letter-exchange': '',
          'x-dead-letter-routing-key': queue,
          'x-expires': ttl + DELAY_QUEUE_EXPIRY,
        },
      });
    }
    await new Promise<void>((resolve, reject) => {
      (this.publisher as ConfirmChannel).sendToQueue(
        target,
        content,
        { ...options, persistent: true },
        (error) => (error ? reject(error) : resolve()),
      );
    });
  }

  /**
   * Declares the queue of RabbitMQ behind a queue of the application, once per connection
   */
  private async assertQueue(queue: string) {
    if (!this.asserted.has(queue)) {
      const declaring = (async () => {
        const preAssertEvent = await this.eventManager.emit(
          new RabbitMQQueuePreAssertEvent({ queue, options: { durable: true } }),
        );
        await this.assert(queue, preAssertEvent.getOptions());
      })();
      this.asserted.set(queue, declaring);
      // A declaration that failed is tried again by the next job
      declaring.catch(() => this.asserted.delete(queue));
    }
    await this.asserted.get(queue);
  }

  private assert(queue: string, options: Options.AssertQueue) {
    return (this.publisher as ConfirmChannel).assertQueue(queue, options);
  }
}
