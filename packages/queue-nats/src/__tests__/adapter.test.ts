import { EventManager } from '@alliage/lifecycle';
import { AbstractQueueAdapter, Delivery } from '@alliage/queue';
import { AckPolicy, RetentionPolicy } from '@nats-io/jetstream';
import { headers as createHeaders } from '@nats-io/transport-node';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { NATS_ADAPTER_NAME, NatsQueueAdapter } from '../adapter';
import { NatsConsumerPreCreateEvent, NatsStreamPreCreateEvent } from '../events';

// What JetStream does with the messages is checked by the conformance cases, against a real
// server (../../integration-tests): here is what the adapter asks of the NATS client
const nats = vi.hoisted(() => ({
  connect: vi.fn(),
  jetstream: vi.fn(),
  jetstreamManager: vi.fn(),
}));

vi.mock('@nats-io/transport-node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nats-io/transport-node')>()),
  connect: nats.connect,
}));
vi.mock('@nats-io/jetstream', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nats-io/jetstream')>()),
  jetstream: nats.jetstream,
  jetstreamManager: nats.jetstreamManager,
}));

describe('queue-nats/adapter', () => {
  describe('NatsQueueAdapter', () => {
    const NOW = 1700000000000;
    const log = { error: vi.fn() };
    let eventManager: EventManager;
    // The messages the server has for the worker, and what was published
    let pending: any[];
    let published: { subject: string; payload: string; headers: Record<string, string>; options: any }[];
    let connection: { close: any };
    let manager: { streams: { info: any; add: any }; consumers: { add: any } };
    let client: { publish: any; consumers: { get: any } };
    let consumer: { next: any };
    let adapters: NatsQueueAdapter[];

    const createAdapter = (config: Record<string, unknown> = {}) => {
      const adapter = new NatsQueueAdapter(
        {
          servers: 'nats://localhost:4222',
          stream: 'JOBS',
          subjectPrefix: 'jobs',
          ackWait: 30000,
          ...config,
        },
        eventManager,
        log as any,
      );
      adapters.push(adapter);
      return adapter;
    };
    const sendOptions = { delay: 0, native: undefined };
    const job = { name: 'welcome', data: { to: 'jane' } };
    const createMessage = (headers: Record<string, string> | null = {}, payload = '{"to":"jane"}') => {
      const messageHeaders = createHeaders();
      Object.entries({ 'Job-Id': 'job-1', 'Job-Name': 'welcome', 'Job-Attempt': '2', ...headers })
        .filter(() => headers !== null)
        .forEach(([name, value]) => messageHeaders.set(name, value));
      return {
        headers: headers === null ? undefined : messageHeaders,
        data: new TextEncoder().encode(payload),
        json: () => JSON.parse(payload),
        ack: vi.fn(),
        nak: vi.fn(),
        working: vi.fn(),
      };
    };
    // Starts consuming, and gives what the handler received
    const consume = async (
      settle: (delivery: Delivery) => unknown = (delivery) => delivery.ack(),
      config: Record<string, unknown> = {},
      concurrency = 2,
    ) => {
      const adapter = createAdapter(config);
      const deliveries: Delivery[] = [];
      await adapter.consume('emails', { concurrency }, async (delivery) => {
        deliveries.push(delivery);
        await settle(delivery);
      });
      return { adapter, deliveries };
    };
    const idle = () =>
      vi.waitFor(() => {
        expect(pending).toEqual([]);
        adapters.forEach((adapter) => expect((adapter as any).inProgress.size).toBe(0));
      });

    beforeEach(() => {
      // The date only: the workers wait with real timers. It moves on a little all the same,
      // each time `vi.waitFor` checks again
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
      log.error.mockClear();
      eventManager = new EventManager();
      pending = [];
      published = [];
      adapters = [];
      connection = { close: vi.fn(async () => {}) };
      manager = {
        streams: { info: vi.fn(async () => ({})), add: vi.fn(async () => ({})) },
        consumers: { add: vi.fn(async () => ({})) },
      };
      consumer = {
        // A server that has nothing answers `null` once the request has expired
        next: vi.fn(async () => {
          if (pending.length === 0) {
            await new Promise((resolve) => {
              setTimeout(resolve, 5);
            });
          }
          return pending.shift() ?? null;
        }),
      };
      client = {
        publish: vi.fn(async (subject: string, payload: string | Uint8Array, options: any) => {
          const { headers, ...others } = options;
          published.push({
            subject,
            payload: typeof payload === 'string' ? payload : new TextDecoder().decode(payload),
            headers: Object.fromEntries(headers.keys().map((name: string) => [name, headers.get(name)])),
            options: others,
          });
        }),
        consumers: { get: vi.fn(async () => consumer) },
      };
      nats.connect.mockReset().mockResolvedValue(connection);
      nats.jetstreamManager.mockReset().mockResolvedValue(manager);
      nats.jetstream.mockReset().mockReturnValue(client);
    });

    afterEach(async () => {
      await Promise.all(adapters.map((adapter) => adapter.close()));
      vi.useRealTimers();
    });

    it('should be a queue adapter named "nats"', () => {
      const adapter = createAdapter();

      expect(adapter).toBeInstanceOf(AbstractQueueAdapter);
      expect(adapter.getName()).toEqual('nats');
      expect(NATS_ADAPTER_NAME).toEqual('nats');
    });

    describe('connection', () => {
      it('should connect to nothing before it is used, and close nothing then', async () => {
        await createAdapter().close();

        expect(nats.connect).not.toHaveBeenCalled();
      });

      it('should connect once, to the servers of the configuration, and never give up reconnecting', async () => {
        const adapter = createAdapter({ servers: 'nats://a:4222, nats://b:4222' });
        const [first] = await Promise.all([
          adapter.getConnection(),
          adapter.send('emails', job, sendOptions),
        ]);

        expect(first).toBe(connection);
        expect(nats.connect).toHaveBeenCalledTimes(1);
        expect(nats.connect).toHaveBeenCalledWith({
          maxReconnectAttempts: -1,
          servers: ['nats://a:4222', 'nats://b:4222'],
        });
        expect(nats.jetstreamManager).toHaveBeenCalledWith(connection);
        expect(nats.jetstream).toHaveBeenCalledWith(connection);
      });

      it('should connect with the options of the NATS client of the configuration', async () => {
        await createAdapter({
          connectionOptions: { token: 'secret', maxReconnectAttempts: 5 },
        }).getConnection();

        expect(nats.connect).toHaveBeenCalledWith({
          token: 'secret',
          maxReconnectAttempts: 5,
          servers: ['nats://localhost:4222'],
        });
      });

      it('should use the stream of the configuration as it is when it exists', async () => {
        await createAdapter().getConnection();

        expect(manager.streams.info).toHaveBeenCalledWith('JOBS');
        expect(manager.streams.add).not.toHaveBeenCalled();
      });

      it('should create the stream when it does not exist, with what a listener of PRE_CREATE set', async () => {
        manager.streams.info.mockRejectedValue(new Error('stream not found'));
        const events: NatsStreamPreCreateEvent[] = [];
        eventManager.on(NatsStreamPreCreateEvent, (event) => {
          events.push(event);
          event.setConfig({ ...event.getConfig(), num_replicas: 3 });
        });
        await createAdapter().getConnection();

        const config = {
          name: 'JOBS',
          subjects: ['jobs.>'],
          retention: RetentionPolicy.Workqueue,
        };
        expect(events).toHaveLength(1);
        expect(manager.streams.add).toHaveBeenCalledWith({ ...config, num_replicas: 3 });
      });

      it('should fail when the server cannot be reached, and try again the next time', async () => {
        const error = new Error('CONNECTION_REFUSED');
        nats.connect.mockRejectedValueOnce(error);
        const adapter = createAdapter();

        await expect(adapter.send('emails', job, sendOptions)).rejects.toBe(error);
        await expect(adapter.send('emails', job, sendOptions)).resolves.toEqual(expect.any(String));
        expect(nats.connect).toHaveBeenCalledTimes(2);
      });
    });

    describe('#getSubject', () => {
      it('should give the subject of a queue, under the prefix of the configuration', () => {
        expect(createAdapter().getSubject('emails')).toEqual('jobs.emails');
      });
    });

    describe('#send', () => {
      it('should publish the data in JSON on the subject of the queue, with what says which job it is', async () => {
        const id = await createAdapter().send('emails', job, sendOptions);

        expect(id).toMatch(/^[0-9a-f-]{36}$/);
        expect(published).toEqual([
          {
            subject: 'jobs.emails',
            payload: '{"to":"jane"}',
            headers: { 'Job-Id': id, 'Job-Name': 'welcome', 'Job-Attempt': '1' },
            options: {},
          },
        ]);
      });

      it('should publish with the options of JetStream the job was sent with, and its headers', async () => {
        const id = await createAdapter().send('emails', job, {
          delay: 0,
          native: { msgID: 'order-42', headers: { Tenant: 'acme', 'Job-Attempt': '9' } },
        });

        expect(published[0].options).toEqual({ msgID: 'order-42' });
        expect(published[0].headers).toEqual({
          Tenant: 'acme',
          'Job-Id': id,
          'Job-Name': 'welcome',
          'Job-Attempt': '1',
        });
      });

      it('should say when a delayed job may be processed', async () => {
        await createAdapter().send('emails', job, { ...sendOptions, delay: 1500.2 });

        expect(published[0].headers['Job-Not-Before']).toEqual(String(NOW + 1501));
      });
    });

    describe('#consume', () => {
      it('should create the consumer of the queue, shared by its workers, and ask it for jobs', async () => {
        await consume(undefined, { ackWait: 5000 });

        expect(manager.consumers.add).toHaveBeenCalledWith('JOBS', {
          durable_name: 'emails',
          ack_policy: AckPolicy.Explicit,
          filter_subject: 'jobs.emails',
          ack_wait: 5000000000,
        });
        expect(client.consumers.get).toHaveBeenCalledWith('JOBS', 'emails');
        await vi.waitFor(() => expect(consumer.next).toHaveBeenCalledWith({ expires: 1000 }));
      });

      it('should create it with a name the server accepts, and with what a listener of PRE_CREATE set', async () => {
        const events: NatsConsumerPreCreateEvent[] = [];
        eventManager.on(NatsConsumerPreCreateEvent, (event) => {
          events.push(event);
          event.setConfig({ ...event.getConfig(), max_deliver: 5 });
        });
        const adapter = createAdapter();
        await adapter.consume('emails.high priority', { concurrency: 1 }, async () => {});

        expect(events[0].getQueue()).toEqual('emails.high priority');
        expect(manager.consumers.add).toHaveBeenCalledWith(
          'JOBS',
          expect.objectContaining({
            durable_name: 'emails_high_priority',
            filter_subject: 'jobs.emails.high priority',
            max_deliver: 5,
          }),
        );
        expect(client.consumers.get).toHaveBeenCalledWith('JOBS', 'emails_high_priority');
      });

      it('should deliver a message with its id, its name, its payload as data, its attempt and itself', async () => {
        const { deliveries } = await consume();
        const message = createMessage();
        pending.push(message);
        await idle();

        expect(deliveries[0].job).toEqual({
          id: 'job-1',
          name: 'welcome',
          data: { to: 'jane' },
          attempt: 2,
        });
        expect(deliveries[0].native).toBe(message);
        expect(message.ack).toHaveBeenCalledTimes(1);
        expect(published).toEqual([]);
      });

      it.each([
        ['without headers', null],
        ['with other headers', { 'Job-Id': '', 'Job-Name': '', 'Job-Attempt': '' }],
      ])('should deliver a message something else published %s: a first attempt, with an id of its own', async (_, headers) => {
        const { deliveries } = await consume();
        pending.push(createMessage(headers));
        await idle();

        expect(deliveries[0].job).toEqual({
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          name: '',
          data: { to: 'jane' },
          attempt: 1,
        });
      });

      it('should give back a job that may not be processed yet, for the time it has to wait', async () => {
        const { deliveries } = await consume();
        const message = createMessage({ 'Job-Not-Before': String(NOW + 400) });
        pending.push(message);
        await idle();

        // What is left of the 400 milliseconds
        expect(message.nak).toHaveBeenCalledTimes(1);
        expect(message.nak.mock.calls[0][0]).toBeGreaterThan(0);
        expect(message.nak.mock.calls[0][0]).toBeLessThanOrEqual(400);
        expect(deliveries).toEqual([]);

        // The server delivers it again once it has waited
        vi.setSystemTime(NOW + 400);
        pending.push(message);
        await idle();
        expect(deliveries).toHaveLength(1);
      });

      it('should publish a job to retry again, as the next attempt, before it acknowledges it', async () => {
        await consume((delivery) => delivery.retry(2000));
        const message = createMessage({ Tenant: 'acme', 'Job-Not-Before': String(NOW - 10) });
        pending.push(message);
        await idle();

        const { 'Job-Not-Before': notBefore, ...headers } = published[0].headers;
        expect(published).toHaveLength(1);
        expect(published[0]).toEqual(
          expect.objectContaining({ subject: 'jobs.emails', payload: '{"to":"jane"}', options: {} }),
        );
        // The message as it was, with its id: the attempt changed, and when it may be processed
        expect(headers).toEqual({
          'Job-Id': 'job-1',
          'Job-Name': 'welcome',
          'Job-Attempt': '3',
          Tenant: 'acme',
        });
        expect(Number(notBefore)).toBeGreaterThanOrEqual(NOW + 2000);
        expect(Number(notBefore)).toBeLessThan(NOW + 3000);
        expect(message.ack).toHaveBeenCalledTimes(1);
      });

      it('should publish a job to retry at once without a time to wait for', async () => {
        await consume((delivery) => delivery.retry(0));
        pending.push(createMessage({ 'Job-Not-Before': String(NOW - 10) }));
        await idle();

        expect(published[0].headers).toEqual({
          'Job-Id': 'job-1',
          'Job-Name': 'welcome',
          'Job-Attempt': '3',
        });
      });

      it('should keep the id it gave to a message that had none when it is retried', async () => {
        const { deliveries } = await consume((delivery) => delivery.retry(0));
        pending.push(createMessage(null));
        await idle();

        expect(published[0].headers['Job-Id']).toEqual(deliveries[0].job.id);
      });

      it('should move a rejected job to the subject of what failed, with the reason, before it acknowledges it', async () => {
        await consume((delivery) => delivery.reject(new Error('Invalid address')));
        const message = createMessage();
        pending.push(message);
        await idle();

        expect(published).toEqual([
          {
            subject: 'jobs.emails.failed',
            payload: '{"to":"jane"}',
            headers: {
              'Job-Id': 'job-1',
              'Job-Name': 'welcome',
              'Job-Attempt': '2',
              'Job-Error': 'Invalid address',
            },
            options: {},
          },
        ]);
        expect(message.ack).toHaveBeenCalledTimes(1);
      });

      it('should reject by itself a message whose payload is not JSON', async () => {
        const { deliveries } = await consume();
        const message = createMessage({}, 'not json');
        pending.push(message);
        await idle();

        expect(deliveries).toEqual([]);
        expect(published[0].subject).toEqual('jobs.emails.failed');
        expect(published[0].headers['Job-Error']).toEqual('The payload of the message is not JSON');
        expect(message.ack).toHaveBeenCalledTimes(1);
        expect(log.error).toHaveBeenCalledWith('NATS message rejected: its payload is not JSON', {
          queue: 'emails',
          jobId: 'job-1',
        });
      });

      it('should tell the server regularly that a job is in progress, until it is done', async () => {
        let finish = () => {};
        await consume(
          async (delivery) => {
            await new Promise<void>((resolve) => {
              finish = resolve;
            });
            await delivery.ack();
          },
          // Every 10 milliseconds
          { ackWait: 30 },
        );
        const message = createMessage();
        pending.push(message);

        await vi.waitFor(() => expect(message.working.mock.calls.length).toBeGreaterThanOrEqual(2));
        finish();
        await idle();
        const calls = message.working.mock.calls.length;
        await new Promise((resolve) => {
          setTimeout(resolve, 40);
        });
        expect(message.working).toHaveBeenCalledTimes(calls);
      });

      it('should not ask for a job while it has as many in progress as its concurrency allows', async () => {
        const finish: (() => void)[] = [];
        const { deliveries } = await consume(
          async (delivery) => {
            await new Promise<void>((resolve) => {
              finish.push(resolve);
            });
            await delivery.ack();
          },
          {},
          1,
        );
        pending.push(createMessage(), createMessage({ 'Job-Id': 'job-2' }));
        await vi.waitFor(() => expect(deliveries).toHaveLength(1));
        const asked = consumer.next.mock.calls.length;
        await new Promise((resolve) => {
          setTimeout(resolve, 30);
        });

        expect(consumer.next).toHaveBeenCalledTimes(asked);
        expect(pending).toHaveLength(1);

        finish[0]();
        await vi.waitFor(() => expect(deliveries).toHaveLength(2));
        finish[1]();
        await idle();
      });

      it('should log a request the server did not answer, and ask again', async () => {
        const error = new Error('TIMEOUT');
        consumer.next.mockRejectedValueOnce(error);
        const { deliveries } = await consume();
        pending.push(createMessage());

        await vi.waitFor(() => expect(deliveries).toHaveLength(1), { timeout: 3000 });
        expect(log.error).toHaveBeenCalledWith('NATS job request failed', { queue: 'emails', error });
      });
    });

    describe('#close', () => {
      it('should stop asking for jobs, wait for the deliveries in progress, then close the connection', async () => {
        let finish = () => {};
        const { adapter, deliveries } = await consume(async (delivery) => {
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
          await delivery.ack();
        });
        const message = createMessage();
        pending.push(message);
        await vi.waitFor(() => expect(deliveries).toHaveLength(1));

        let closed = false;
        const closing = adapter.close().then(() => {
          closed = true;
        });
        await new Promise((resolve) => {
          setTimeout(resolve, 30);
        });
        const asked = consumer.next.mock.calls.length;
        expect(closed).toBe(false);
        expect(connection.close).not.toHaveBeenCalled();

        finish();
        await closing;
        expect(message.ack).toHaveBeenCalledTimes(1);
        expect(connection.close).toHaveBeenCalledTimes(1);
        expect(consumer.next).toHaveBeenCalledTimes(asked);
      });

      it('should give back at once a job the server answered with while it was closing', async () => {
        let answer: (message: unknown) => void = () => {};
        consumer.next.mockImplementation(
          () =>
            new Promise((resolve) => {
              answer = resolve;
            }),
        );
        const { adapter, deliveries } = await consume();
        await vi.waitFor(() => expect(consumer.next).toHaveBeenCalled());
        const message = createMessage();

        const closing = adapter.close();
        answer(message);
        await closing;

        expect(message.nak).toHaveBeenCalledWith();
        expect(deliveries).toEqual([]);
      });
    });
  });
});
