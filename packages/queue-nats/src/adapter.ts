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
  AckPolicy,
  Consumer,
  JetStreamClient,
  JetStreamManager,
  JetStreamPublishOptions,
  JsMsg,
  RetentionPolicy,
  jetstream,
  jetstreamManager,
} from '@nats-io/jetstream';
import { NatsConnection, connect, headers as createHeaders } from '@nats-io/transport-node';

import { Config } from './config.js';
import { NatsConsumerPreCreateEvent, NatsStreamPreCreateEvent } from './events.js';

export const NATS_ADAPTER_NAME = 'nats';

/**
 * The headers a message says which job it is with, and the one a rejected message carries
 * the reason in
 */
export const ID_HEADER = 'Job-Id';
export const NAME_HEADER = 'Job-Name';
export const ATTEMPT_HEADER = 'Job-Attempt';
export const NOT_BEFORE_HEADER = 'Job-Not-Before';
export const ERROR_HEADER = 'Job-Error';

// How long a worker asks the server for a job before it asks again, in milliseconds: the
// least the client accepts, and the most `close()` waits for a worker that has nothing to do
const PULL_EXPIRY = 1000;

/**
 * What a job can be sent with as `native` options: the publish options of JetStream, with
 * the headers as a plain object
 */
export type NatsSendOptions = Omit<Partial<JetStreamPublishOptions>, 'headers'> & {
  headers?: Record<string, string>;
};

interface Connected {
  connection: NatsConnection;
  client: JetStreamClient;
  manager: JetStreamManager;
}

/**
 * Carries the jobs through NATS JetStream. A job is a message of the stream of the
 * configuration, on the subject of its queue; its id, its name and its attempt are headers,
 * its data the JSON payload. A delivery has the message of JetStream as `native`.
 */
export class NatsQueueAdapter extends AbstractQueueAdapter {
  private connecting?: Promise<Connected>;

  private workers: Promise<void>[] = [];

  private inProgress = new Set<Promise<void>>();

  private closed = false;

  constructor(
    private config: Config,
    private eventManager: EventManager,
    private log: Logger,
  ) {
    super();
  }

  getName() {
    return NATS_ADAPTER_NAME;
  }

  /**
   * The connection of the NATS client, for what only NATS offers: other subjects, other
   * streams, key-value stores...
   */
  async getConnection() {
    return (await this.connect()).connection;
  }

  /**
   * The subject the jobs of a queue are published on
   */
  getSubject(queue: string) {
    return `${this.config.subjectPrefix}.${queue}`;
  }

  async send(queue: string, job: JobPayload, { delay, native }: AdapterSendOptions) {
    const { headers, ...options } = (native ?? {}) as NatsSendOptions;
    const id = randomUUID();
    await this.publish(
      this.getSubject(queue),
      JSON.stringify(job.data),
      {
        ...headers,
        [ID_HEADER]: id,
        [NAME_HEADER]: job.name,
        [ATTEMPT_HEADER]: '1',
        ...this.notBefore(delay),
      },
      options,
    );
    return id;
  }

  async consume(queue: string, { concurrency }: ConsumeOptions, handle: DeliveryHandler) {
    const { client, manager } = await this.connect();
    const preCreateEvent = await this.eventManager.emit(
      new NatsConsumerPreCreateEvent({
        queue,
        config: {
          // A name the server accepts, whatever the queue is called
          durable_name: queue.replace(/[^A-Za-z0-9_-]/g, '_'),
          ack_policy: AckPolicy.Explicit,
          filter_subject: this.getSubject(queue),
          // In nanoseconds
          ack_wait: this.config.ackWait * 1e6,
        },
      }),
    );
    const consumerConfig = preCreateEvent.getConfig();
    // Shared by every worker of the queue: created by the first one, found by the others
    await manager.consumers.add(this.config.stream, consumerConfig);
    const consumer = await client.consumers.get(
      this.config.stream,
      consumerConfig.durable_name as string,
    );
    this.workers.push(this.work(queue, consumer, concurrency, handle));
  }

  async close() {
    if (!this.connecting) {
      return;
    }
    this.closed = true;
    // They stop asking for jobs, at the latest when the request they are waiting on expires
    await Promise.all(this.workers);
    await Promise.all(this.inProgress);
    await (await this.connecting).connection.close();
  }

  private connect() {
    if (!this.connecting) {
      this.connecting = (async () => {
        const connection = await connect({
          // The client gives up after ten attempts otherwise, and the worker with it
          maxReconnectAttempts: -1,
          ...this.config.connectionOptions,
          servers: this.config.servers.split(',').map((server) => server.trim()),
        });
        const manager = await jetstreamManager(connection);
        // The stream is used as it is when it exists: only a missing one is created
        const exists = await manager.streams.info(this.config.stream).then(
          () => true,
          () => false,
        );
        if (!exists) {
          const preCreateEvent = await this.eventManager.emit(
            new NatsStreamPreCreateEvent({
              config: {
                name: this.config.stream,
                subjects: [`${this.config.subjectPrefix}.>`],
                // A job is removed once a worker acknowledged it, and goes to one worker only
                retention: RetentionPolicy.Workqueue,
              },
            }),
          );
          await manager.streams.add(preCreateEvent.getConfig());
        }
        return { connection, manager, client: jetstream(connection) };
      })();
      // A connection that could not be opened is tried again by the next job
      this.connecting.catch(() => {
        this.connecting = undefined;
      });
    }
    return this.connecting;
  }

  /**
   * Asks the server for a job each time the worker can take one more, until it is closed
   */
  private async work(
    queue: string,
    consumer: Consumer,
    concurrency: number,
    handle: DeliveryHandler,
  ) {
    let active = 0;
    let free = () => {};
    while (!this.closed) {
      if (active >= concurrency) {
        await new Promise<void>((resolve) => {
          free = resolve;
        });
      } else {
        let message: JsMsg | null = null;
        try {
          message = await consumer.next({ expires: PULL_EXPIRY });
        } catch (error) {
          // The connection is lost, and opened again by the client: no need to ask faster
          this.log.error('NATS job request failed', { queue, error });
          await new Promise((resolve) => {
            setTimeout(resolve, PULL_EXPIRY);
          });
        }
        if (message && this.closed) {
          // Asked for before the adapter was closed: another worker gets it at once
          message.nak();
        } else if (message) {
          active += 1;
          const done: Promise<void> = this.deliver(queue, message, handle).finally(() => {
            active -= 1;
            this.inProgress.delete(done);
            free();
          });
          this.inProgress.add(done);
        }
      }
    }
  }

  private async deliver(queue: string, message: JsMsg, handle: DeliveryHandler) {
    const header = (name: string) => message.headers?.get(name) || undefined;
    const waiting = Number(header(NOT_BEFORE_HEADER) ?? 0) - Date.now();
    if (waiting > 0) {
      // JetStream does not delay the first delivery of a message: the worker gives it back
      // for the time it still has to wait
      message.nak(waiting);
      return;
    }

    const attempt = Number(header(ATTEMPT_HEADER) ?? 1);
    // A message something else published may have none: it keeps the one it is given here
    const id = header(ID_HEADER) ?? randomUUID();
    // The same message, published again with what changed: it is acknowledged once the
    // server has it
    const move = async (subject: string, changes: Record<string, string>) => {
      const kept: Record<string, string> = {};
      message.headers?.keys().forEach((name) => {
        kept[name] = message.headers?.get(name) as string;
      });
      delete kept[NOT_BEFORE_HEADER];
      await this.publish(subject, message.data, { ...kept, [ID_HEADER]: id, ...changes });
      message.ack();
    };
    // On a subject of its own, which nothing consumes: what failed waits there to be looked at
    const reject = (error: Error) =>
      move(`${this.getSubject(queue)}.failed`, { [ERROR_HEADER]: error.message });

    let data: unknown;
    try {
      data = message.json();
    } catch {
      // Not a job of the queue module, and nothing a processor could be given
      this.log.error('NATS message rejected: its payload is not JSON', { queue, jobId: id });
      await reject(new Error('The payload of the message is not JSON'));
      return;
    }

    // Told regularly that the job is in progress, or the server would deliver it again
    const working = setInterval(() => message.working(), this.config.ackWait / 3);
    try {
      await handle({
        job: { id, name: header(NAME_HEADER) ?? '', data, attempt },
        native: message,
        ack: () => message.ack(),
        retry: (delay) =>
          move(this.getSubject(queue), {
            [ATTEMPT_HEADER]: String(attempt + 1),
            ...this.notBefore(delay),
          }),
        reject,
      });
    } finally {
      clearInterval(working);
    }
  }

  private notBefore(delay: number): Record<string, string> {
    return delay > 0 ? { [NOT_BEFORE_HEADER]: String(Date.now() + Math.ceil(delay)) } : {};
  }

  private async publish(
    subject: string,
    payload: string | Uint8Array,
    headers: Record<string, string>,
    options: Partial<JetStreamPublishOptions> = {},
  ) {
    const { client } = await this.connect();
    const messageHeaders = createHeaders();
    Object.entries(headers).forEach(([name, value]) => messageHeaders.set(name, value));
    // Resolves once the server has stored the message
    await client.publish(subject, payload, { ...options, headers: messageHeaders });
  }
}
