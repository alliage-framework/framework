import { EventManager } from '@alliage/lifecycle';
import { AbstractQueueAdapter, Delivery } from '@alliage/queue';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { RABBITMQ_ADAPTER_NAME, RabbitMQQueueAdapter } from '../adapter';
import { RabbitMQQueuePreAssertEvent } from '../events';

// What RabbitMQ does with the messages is checked by the conformance cases, against a real
// broker (../../integration-tests): here is what the adapter asks of amqplib
const amqp = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock('amqplib', () => amqp);

describe('queue-rabbitmq/adapter', () => {
  describe('RabbitMQQueueAdapter', () => {
    const log = { error: vi.fn(), warn: vi.fn() };
    let eventManager: EventManager;
    // What amqplib was asked, in order
    let calls: string[];
    // The channels of each connection: the one that publishes, then one per consumer
    let channels: any[];
    let connection: any;

    function createChannel(name: string) {
      const channel = {
        name,
        assertQueue: vi.fn(async (queue: string) => void calls.push(`${name}.assertQueue(${queue})`)),
        sendToQueue: vi.fn((queue: string, _content, _options, callback: (error?: Error) => void) => {
          calls.push(`${name}.sendToQueue(${queue})`);
          callback();
        }),
        prefetch: vi.fn(async (count: number) => void calls.push(`${name}.prefetch(${count})`)),
        consume: vi.fn(async (queue: string) => {
          calls.push(`${name}.consume(${queue})`);
          return { consumerTag: `tag-of-${name}` };
        }),
        cancel: vi.fn(async (tag: string) => void calls.push(`${name}.cancel(${tag})`)),
        ack: vi.fn(() => void calls.push(`${name}.ack`)),
      };
      channels.push(channel);
      return channel;
    }

    // What a connection of amqplib gives once it is opened
    const createModel = () => {
      let consumers = 0;
      return {
        createConfirmChannel: vi.fn(async () => createChannel('publisher')),
        createChannel: vi.fn(async () => {
          consumers += 1;
          return createChannel(`consumer${consumers}`);
        }),
      };
    };

    const createAdapter = (config: Record<string, unknown> = {}) =>
      new RabbitMQQueueAdapter(
        { url: 'amqp://localhost', ...config },
        eventManager,
        log as any,
      );
    const sendOptions = { delay: 0, native: undefined };
    const job = { name: 'welcome', data: { to: 'jane' } };
    const lastPublished = () => {
      const [queue, content, options] = channels[0].sendToQueue.mock.lastCall;
      return { queue, content: content.toString(), options };
    };

    beforeEach(() => {
      log.error.mockClear();
      log.warn.mockClear();
      eventManager = new EventManager();
      calls = [];
      channels = [];
      amqp.connect.mockReset();
      amqp.connect.mockImplementation(async (_url, options) => {
        connection = {
          listeners: {} as Record<string, (error: Error) => void>,
          on: vi.fn((event: string, listener: (error: Error) => void) => {
            connection.listeners[event] = listener;
          }),
          // Opens the connection, as amqplib does again each time it is lost
          open: () => options.recovery.setup(createModel()),
          waitForConnect: vi.fn(async () => {
            await connection.open();
            return connection;
          }),
          close: vi.fn(async () => void calls.push('connection.close')),
        };
        return connection;
      });
    });

    it('should be a queue adapter named "rabbitmq"', () => {
      const adapter = createAdapter();

      expect(adapter).toBeInstanceOf(AbstractQueueAdapter);
      expect(adapter.getName()).toEqual('rabbitmq');
      expect(RABBITMQ_ADAPTER_NAME).toEqual('rabbitmq');
    });

    describe('connection', () => {
      it('should connect to nothing before it is used, and close nothing then', async () => {
        await createAdapter().close();

        expect(amqp.connect).not.toHaveBeenCalled();
      });

      it('should connect once, with the options of the configuration and the recovery of amqplib', async () => {
        const adapter = createAdapter({
          socketOptions: { timeout: 5000 },
          recovery: { maxDelay: 1000, initialMaxRetries: 3 },
        });
        await Promise.all([adapter.send('emails', job, sendOptions), adapter.getConnection()]);
        await adapter.send('emails', job, sendOptions);

        expect(amqp.connect).toHaveBeenCalledTimes(1);
        expect(amqp.connect).toHaveBeenCalledWith('amqp://localhost', {
          timeout: 5000,
          recovery: {
            maxDelay: 1000,
            initialMaxRetries: 3,
            setup: expect.any(Function),
            waitForConnect: false,
          },
        });
      });

      it('should not retry the first connection for ever by default', async () => {
        await createAdapter().getConnection();

        expect(amqp.connect.mock.lastCall![1].recovery.initialMaxRetries).toBe(0);
      });

      it('should give the current connection of amqplib', async () => {
        const adapter = createAdapter();
        const first = await adapter.getConnection();
        await connection.open();

        expect(first).toEqual(expect.objectContaining({ createChannel: expect.any(Function) }));
        expect(await adapter.getConnection()).not.toBe(first);
      });

      it('should log the errors of the connection, and that it was lost', async () => {
        await createAdapter().getConnection();
        const error = new Error('socket closed');
        connection.listeners.error(error);
        connection.listeners.disconnect(error);

        expect(log.error).toHaveBeenCalledWith('RabbitMQ connection error', { error });
        expect(log.warn).toHaveBeenCalledWith('RabbitMQ connection lost, to be opened again', {
          error,
        });
      });

      it('should fail when the broker cannot be reached, and try again the next time', async () => {
        const error = new Error('ECONNREFUSED');
        amqp.connect.mockRejectedValueOnce(error);
        const adapter = createAdapter();

        await expect(adapter.send('emails', job, sendOptions)).rejects.toBe(error);
        await expect(adapter.send('emails', job, sendOptions)).resolves.toEqual(expect.any(String));
        expect(amqp.connect).toHaveBeenCalledTimes(2);
      });
    });

    describe('#send', () => {
      it('should declare a durable queue once, publish a persistent message to it and return its id', async () => {
        const adapter = createAdapter();
        const id = await adapter.send('emails', job, sendOptions);
        await adapter.send('emails', job, sendOptions);

        expect(calls).toEqual([
          'publisher.assertQueue(emails)',
          'publisher.sendToQueue(emails)',
          'publisher.sendToQueue(emails)',
        ]);
        expect(channels[0].assertQueue).toHaveBeenCalledWith('emails', { durable: true });
        expect(id).toMatch(/^[0-9a-f-]{36}$/);
        expect(channels[0].sendToQueue.mock.calls[0].slice(0, 3)).toEqual([
          'emails',
          Buffer.from('{"to":"jane"}'),
          {
            messageId: id,
            type: 'welcome',
            contentType: 'application/json',
            persistent: true,
            headers: { 'x-attempt': 1 },
          },
        ]);
      });

      it('should publish with the options of amqplib the job was sent with, but for what says which job it is', async () => {
        const adapter = createAdapter();
        const id = await adapter.send('emails', job, {
          delay: 0,
          native: {
            priority: 5,
            correlationId: 'abc',
            headers: { tenant: 'acme', 'x-attempt': 9 },
            messageId: 'custom',
            type: 'other',
          },
        });

        expect(lastPublished().options).toEqual({
          priority: 5,
          correlationId: 'abc',
          messageId: id,
          type: 'welcome',
          contentType: 'application/json',
          persistent: true,
          headers: { tenant: 'acme', 'x-attempt': 1 },
        });
      });

      it('should publish a delayed job to a queue where it waits, then is sent to its own', async () => {
        await createAdapter().send('emails', job, { ...sendOptions, delay: 1500.2 });

        expect(calls).toEqual([
          'publisher.assertQueue(emails)',
          'publisher.assertQueue(emails.delay.1501)',
          'publisher.sendToQueue(emails.delay.1501)',
        ]);
        expect(channels[0].assertQueue).toHaveBeenLastCalledWith('emails.delay.1501', {
          durable: true,
          arguments: {
            'x-message-ttl': 1501,
            'x-dead-letter-exchange': '',
            'x-dead-letter-routing-key': 'emails',
            'x-expires': 61501,
          },
        });
      });

      it('should declare the queue with the options a listener of PRE_ASSERT set', async () => {
        const events: RabbitMQQueuePreAssertEvent[] = [];
        const options = { durable: true, arguments: { 'x-queue-type': 'quorum' } };
        eventManager.on(RabbitMQQueuePreAssertEvent, (event) => {
          events.push(event);
          event.setOptions(options);
        });
        await createAdapter().send('emails', job, sendOptions);

        expect(events[0].getQueue()).toEqual('emails');
        expect(channels[0].assertQueue).toHaveBeenCalledWith('emails', options);
      });

      it('should fail when the queue cannot be declared, and try again the next time', async () => {
        const adapter = createAdapter();
        await adapter.getConnection();
        const error = new Error('PRECONDITION_FAILED');
        channels[0].assertQueue.mockRejectedValueOnce(error);

        await expect(adapter.send('emails', job, sendOptions)).rejects.toBe(error);
        await adapter.send('emails', job, sendOptions);
        expect(channels[0].assertQueue).toHaveBeenCalledTimes(2);
      });

      it('should fail when the broker does not confirm the message', async () => {
        const adapter = createAdapter();
        await adapter.getConnection();
        const error = new Error('nacked');
        channels[0].sendToQueue.mockImplementationOnce((_queue, _content, _options, callback) =>
          callback(error),
        );

        await expect(adapter.send('emails', job, sendOptions)).rejects.toBe(error);
      });
    });

    describe('#consume', () => {
      const createMessage = (properties: Record<string, unknown> = {}, body = '{"to":"jane"}') => ({
        content: Buffer.from(body),
        fields: { deliveryTag: 1 },
        properties: {
          contentType: 'application/json',
          headers: { 'x-attempt': 2, tenant: 'acme' },
          deliveryMode: 2,
          priority: 5,
          correlationId: undefined,
          messageId: 'job-1',
          type: 'welcome',
          ...properties,
        },
      });
      // Starts consuming, and gives what delivers a message of the broker to the handler
      const consume = async (settle: (delivery: Delivery) => unknown = (delivery) => delivery.ack()) => {
        const adapter = createAdapter();
        const deliveries: Delivery[] = [];
        await adapter.consume('emails', { concurrency: 3 }, async (delivery) => {
          deliveries.push(delivery);
          await settle(delivery);
        });
        calls = [];
        return {
          adapter,
          deliveries,
          deliver: async (message: unknown, channel = channels[1]) => {
            channel.consume.mock.lastCall[1](message);
            // The delivery goes on by itself: what it does is waited for through the adapter
            await vi.waitFor(() => expect((adapter as any).inProgress.size).toBe(0));
          },
        };
      };

      it('should consume the queue on a channel of its own, limited to the concurrency', async () => {
        const adapter = createAdapter();
        await adapter.consume('emails', { concurrency: 3 }, async () => {});

        expect(calls).toEqual([
          'consumer1.prefetch(3)',
          'publisher.assertQueue(emails)',
          'consumer1.consume(emails)',
        ]);
      });

      it('should deliver a message with its id, its type as name, its body as data, its attempt and itself', async () => {
        const { deliveries, deliver } = await consume();
        const message = createMessage();
        await deliver(message);

        expect(deliveries[0].job).toEqual({
          id: 'job-1',
          name: 'welcome',
          data: { to: 'jane' },
          attempt: 2,
        });
        expect(deliveries[0].native).toBe(message);
        // Acknowledged on the channel it came from
        expect(calls).toEqual(['consumer1.ack']);
        expect(channels[1].ack).toHaveBeenCalledWith(message);
      });

      it('should deliver a message something else published: a first attempt, with an id of its own', async () => {
        const { deliveries, deliver } = await consume();
        await deliver(createMessage({ headers: undefined, messageId: undefined, type: undefined }));

        expect(deliveries[0].job).toEqual({
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          name: '',
          data: { to: 'jane' },
          attempt: 1,
        });
      });

      it('should ignore the end of a consumer the broker cancelled', async () => {
        const { deliveries, deliver } = await consume();
        await deliver(null);

        expect(deliveries).toEqual([]);
      });

      it('should send a job to retry again, to wait, as the next attempt, before it acknowledges it', async () => {
        const { deliver } = await consume((delivery) => delivery.retry(2000));
        const message = createMessage();
        await deliver(message);

        expect(calls).toEqual([
          'publisher.assertQueue(emails.delay.2000)',
          'publisher.sendToQueue(emails.delay.2000)',
          'consumer1.ack',
        ]);
        expect(lastPublished()).toEqual({
          queue: 'emails.delay.2000',
          content: '{"to":"jane"}',
          // The message as it was, with its id: only the attempt changed
          options: {
            contentType: 'application/json',
            priority: 5,
            messageId: 'job-1',
            type: 'welcome',
            persistent: true,
            headers: { 'x-attempt': 3, tenant: 'acme' },
          },
        });
      });

      it('should send a job to retry at once straight to its queue', async () => {
        const { deliver } = await consume((delivery) => delivery.retry(0));
        await deliver(createMessage());

        expect(calls).toEqual(['publisher.sendToQueue(emails)', 'consumer1.ack']);
      });

      it('should keep the id it gave to a message that had none when it is retried', async () => {
        const { deliveries, deliver } = await consume((delivery) => delivery.retry(0));
        await deliver(createMessage({ messageId: undefined }));

        expect(lastPublished().options.messageId).toEqual(deliveries[0].job.id);
      });

      it('should move a rejected job to the queue of what failed, with the reason, before it acknowledges it', async () => {
        const { deliver } = await consume((delivery) => delivery.reject(new Error('Invalid address')));
        await deliver(createMessage());

        expect(calls).toEqual([
          'publisher.assertQueue(emails.failed)',
          'publisher.sendToQueue(emails.failed)',
          'consumer1.ack',
        ]);
        expect(channels[0].assertQueue).toHaveBeenCalledWith('emails.failed', { durable: true });
        expect(lastPublished().options.headers).toEqual({
          'x-attempt': 2,
          tenant: 'acme',
          'x-error': 'Invalid address',
        });
      });

      it('should reject by itself a message whose body is not JSON', async () => {
        const { deliveries, deliver } = await consume();
        await deliver(createMessage({}, 'not json'));

        expect(deliveries).toEqual([]);
        expect(calls).toEqual([
          'publisher.assertQueue(emails.failed)',
          'publisher.sendToQueue(emails.failed)',
          'consumer1.ack',
        ]);
        expect(lastPublished().options.headers['x-error']).toEqual(
          'The body of the message is not JSON',
        );
        expect(log.error).toHaveBeenCalledWith('RabbitMQ message rejected: its body is not JSON', {
          queue: 'emails',
          jobId: 'job-1',
        });
      });

      it('should declare and consume again when the connection is opened again', async () => {
        const { adapter, deliveries, deliver } = await consume();
        await adapter.consume('reports', { concurrency: 1 }, async () => {});
        calls = [];
        channels = [];
        await connection.open();

        expect(calls).toEqual([
          'consumer1.prefetch(3)',
          'publisher.assertQueue(emails)',
          'consumer1.consume(emails)',
          'consumer2.prefetch(1)',
          'publisher.assertQueue(reports)',
          'consumer2.consume(reports)',
        ]);

        // With the channels of the new connection
        calls = [];
        await deliver(createMessage(), channels[1]);
        expect(deliveries).toHaveLength(1);
        expect(calls).toEqual(['consumer1.ack']);
      });
    });

    describe('#close', () => {
      it('should stop consuming, wait for the deliveries in progress, then close the connection', async () => {
        const adapter = createAdapter();
        let finish = () => {};
        await adapter.consume('emails', { concurrency: 1 }, async (delivery) => {
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
          await delivery.ack();
        });
        channels[1].consume.mock.lastCall[1]({
          content: Buffer.from('null'),
          properties: { headers: {} },
        });
        calls = [];

        let closed = false;
        const closing = adapter.close().then(() => {
          closed = true;
        });
        await new Promise((resolve) => {
          setTimeout(resolve, 20);
        });
        expect(calls).toEqual(['consumer1.cancel(tag-of-consumer1)']);
        expect(closed).toBe(false);

        finish();
        await closing;
        expect(calls).toEqual([
          'consumer1.cancel(tag-of-consumer1)',
          'consumer1.ack',
          'connection.close',
        ]);
      });

      it('should close as well when a consumer went with a connection that was lost', async () => {
        const adapter = createAdapter();
        await adapter.consume('emails', { concurrency: 1 }, async () => {});
        channels[1].cancel.mockRejectedValue(new Error('Channel closed'));

        await expect(adapter.close()).resolves.toBeUndefined();
        expect(connection.close).toHaveBeenCalledTimes(1);
      });

      it('should not consume anymore if the connection is opened again meanwhile', async () => {
        const adapter = createAdapter();
        await adapter.consume('emails', { concurrency: 1 }, async () => {});
        await adapter.close();
        calls = [];
        await connection.open();

        expect(calls).toEqual([]);
      });
    });
  });
});
