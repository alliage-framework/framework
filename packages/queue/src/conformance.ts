import assert from 'assert/strict';
import { randomUUID } from 'crypto';

import { AbstractQueueAdapter, Delivery } from './adapter/index.js';

export interface AdapterConformanceCase {
  name: string;
  /**
   * Rejects with what the adapter got wrong
   * @param createAdapter Called once: the case uses one adapter, on queues of its own, and
   * closes it
   * @param timeout How long the case waits for a delivery before it gives up, in
   * milliseconds: 10 seconds by default
   */
  run(createAdapter: () => AbstractQueueAdapter, timeout?: number): Promise<void>;
}

// How long a case waits for what must happen, unless it is told otherwise, and for what must not
const TIMEOUT = 10000;
const QUIET = 300;
const DELAY = 400;
// What a timer of the broker or of Node.js may be early by
const TOLERANCE = 50;

const pause = (duration: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, duration);
  });

type WaitFor = (condition: () => boolean, what: string) => Promise<void>;

const createWaitFor =
  (timeout: number): WaitFor =>
  async (condition, what) => {
    const deadline = Date.now() + timeout;
    while (!condition()) {
      assert.ok(Date.now() < deadline, `Timed out waiting for ${what}`);
      await pause(10);
    }
  };

/**
 * What holds the handlers of a case until it lets them go on
 */
function createGate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open: () => open() };
}

// A queue nothing else uses: the cases can run against a broker that is shared
const createQueueName = () => `conformance-${randomUUID()}`;

interface Received {
  delivery: Delivery;
  at: number;
}

/**
 * Consumes a queue the way the worker does: the handler never rejects, and what `settle`
 * throws is kept for the end of the case
 */
async function consume(
  adapter: AbstractQueueAdapter,
  queue: string,
  settle: (delivery: Delivery, received: Received[]) => unknown = (delivery) => delivery.ack(),
  concurrency = 1,
) {
  const received: Received[] = [];
  const errors: unknown[] = [];
  await adapter.consume(queue, { concurrency }, async (delivery) => {
    received.push({ delivery, at: Date.now() });
    try {
      await settle(delivery, received);
    } catch (error) {
      errors.push(error);
    }
  });
  return {
    received,
    jobs: () => received.map(({ delivery }) => delivery.job),
    check: () => {
      if (errors.length > 0) {
        throw errors[0];
      }
    },
  };
}

const send = (adapter: AbstractQueueAdapter, queue: string, name: string, data: unknown, delay = 0) =>
  adapter.send(queue, { name, data }, { delay, native: undefined });

/**
 * Runs a case with an adapter that is closed whatever happens
 */
const withAdapter =
  (run: (adapter: AbstractQueueAdapter, waitFor: WaitFor) => Promise<void>) =>
  async (createAdapter: () => AbstractQueueAdapter, timeout = TIMEOUT) => {
    const adapter = createAdapter();
    try {
      await run(adapter, createWaitFor(timeout));
    } finally {
      await adapter.close();
    }
  };

/**
 * What every queue adapter must do, whatever its broker: the executable form of the contract
 * of `AbstractQueueAdapter`. An adapter runs them in its tests, against a real broker:
 *
 *   it.each(adapterConformanceCases)('$name', ({ run }) => run(() => new MyAdapter(options)));
 */
export const adapterConformanceCases: AdapterConformanceCase[] = [
  {
    name: 'delivers a job once, with its id, its name, its data as JSON gives it back and the attempt 1',
    run: withAdapter(async (adapter, waitFor) => {
      const queue = createQueueName();
      const data = { to: 'jane', sentAt: new Date(0), tags: ['a', null, 1.5], nested: { ok: true } };
      const id = await send(adapter, queue, 'welcome', data);
      const consumer = await consume(adapter, queue);

      await waitFor(() => consumer.received.length > 0, 'the job to be delivered');
      await pause(QUIET);

      assert.equal(typeof id, 'string');
      assert.notEqual(id, '');
      assert.deepEqual(consumer.jobs(), [
        { id, name: 'welcome', data: JSON.parse(JSON.stringify(data)), attempt: 1 },
      ]);
      consumer.check();
    }),
  },
  {
    name: 'delivers the jobs that were sent before the queue was consumed, and those sent after',
    run: withAdapter(async (adapter, waitFor) => {
      const queue = createQueueName();
      await send(adapter, queue, 'before', 1);
      await send(adapter, queue, 'before', 2);
      const consumer = await consume(adapter, queue);
      await send(adapter, queue, 'after', 3);

      await waitFor(() => consumer.received.length >= 3, 'the three jobs to be delivered');

      assert.deepEqual(
        consumer
          .jobs()
          .map(({ name, data }) => [name, data])
          .sort(),
        [
          ['after', 3],
          ['before', 1],
          ['before', 2],
        ],
      );
      // Each job has an id of its own
      assert.equal(new Set(consumer.jobs().map(({ id }) => id)).size, 3);
      consumer.check();
    }),
  },
  {
    name: 'keeps the jobs of each queue apart',
    run: withAdapter(async (adapter, waitFor) => {
      const [first, second] = [createQueueName(), createQueueName()];
      const firstConsumer = await consume(adapter, first);
      const secondConsumer = await consume(adapter, second);
      await send(adapter, first, 'job', 'for the first queue');
      await send(adapter, second, 'job', 'for the second queue');

      await waitFor(
        () => firstConsumer.received.length > 0 && secondConsumer.received.length > 0,
        'a job to be delivered in each queue',
      );
      await pause(QUIET);

      assert.deepEqual(
        firstConsumer.jobs().map(({ data }) => data),
        ['for the first queue'],
      );
      assert.deepEqual(
        secondConsumer.jobs().map(({ data }) => data),
        ['for the second queue'],
      );
    }),
  },
  {
    name: 'does not deliver a delayed job before its delay',
    run: withAdapter(async (adapter, waitFor) => {
      const queue = createQueueName();
      const consumer = await consume(adapter, queue);
      const sentAt = Date.now();
      await send(adapter, queue, 'later', null, DELAY);
      await send(adapter, queue, 'now', null);

      await waitFor(() => consumer.received.length >= 2, 'the two jobs to be delivered');

      const [now, later] = consumer.received;
      // The job that does not wait is not held back by the one that does
      assert.equal(now.delivery.job.name, 'now');
      assert.equal(later.delivery.job.name, 'later');
      assert.ok(
        later.at - sentAt >= DELAY - TOLERANCE,
        `Delivered ${later.at - sentAt} ms after it was sent with a delay of ${DELAY} ms`,
      );
    }),
  },
  {
    name: 'delivers a retried job again, after the delay, with the same id and the next attempt',
    run: withAdapter(async (adapter, waitFor) => {
      const queue = createQueueName();
      const consumer = await consume(adapter, queue, (delivery) =>
        delivery.job.attempt < 3 ? delivery.retry(DELAY) : delivery.ack(),
      );
      const id = await send(adapter, queue, 'flaky', { kept: true });

      await waitFor(() => consumer.received.length >= 3, 'the job to be delivered three times');
      await pause(QUIET);

      assert.deepEqual(consumer.jobs(), [
        { id, name: 'flaky', data: { kept: true }, attempt: 1 },
        { id, name: 'flaky', data: { kept: true }, attempt: 2 },
        { id, name: 'flaky', data: { kept: true }, attempt: 3 },
      ]);
      const [first, second, third] = consumer.received.map(({ at }) => at);
      assert.ok(second - first >= DELAY - TOLERANCE, `Retried after ${second - first} ms`);
      assert.ok(third - second >= DELAY - TOLERANCE, `Retried after ${third - second} ms`);
      consumer.check();
    }),
  },
  {
    name: 'never delivers a rejected job again, and goes on with the others',
    run: withAdapter(async (adapter, waitFor) => {
      const queue = createQueueName();
      const consumer = await consume(adapter, queue, (delivery) =>
        delivery.job.name === 'broken' ? delivery.reject(new Error('for good')) : delivery.ack(),
      );
      await send(adapter, queue, 'broken', null);
      await send(adapter, queue, 'fine', null);

      await waitFor(() => consumer.received.length >= 2, 'the two jobs to be delivered');
      await pause(QUIET);

      assert.deepEqual(
        consumer.jobs().map(({ name, attempt }) => [name, attempt]),
        [
          ['broken', 1],
          ['fine', 1],
        ],
      );
      consumer.check();
    }),
  },
  {
    name: 'has as many deliveries of a queue in progress as its concurrency allows, and no more',
    run: withAdapter(async (adapter, waitFor) => {
      const queue = createQueueName();
      let inProgress = 0;
      let most = 0;
      const gate = createGate();
      const consumer = await consume(
        adapter,
        queue,
        async (delivery) => {
          inProgress += 1;
          most = Math.max(most, inProgress);
          await gate.opened;
          inProgress -= 1;
          await delivery.ack();
        },
        2,
      );
      for (let index = 0; index < 5; index += 1) {
        await send(adapter, queue, 'job', index);
      }

      try {
        await waitFor(() => inProgress >= 2, 'two jobs to be in progress together');
        await pause(QUIET);
        assert.equal(
          consumer.received.length,
          2,
          'A third job was delivered while two were in progress',
        );
      } finally {
        // Whatever happened, or the adapter could never be closed
        gate.open();
      }

      await waitFor(() => consumer.received.length >= 5, 'the five jobs to be delivered');
      assert.equal(most, 2);
      consumer.check();
    }),
  },
  {
    name: 'waits for the deliveries in progress when it is closed, and delivers nothing afterwards',
    run: async (createAdapter, timeout = TIMEOUT) => {
      const adapter = createAdapter();
      const waitFor = createWaitFor(timeout);
      const queue = createQueueName();
      const gate = createGate();
      let closed = false;
      try {
        const consumer = await consume(adapter, queue, async (delivery) => {
          await gate.opened;
          await delivery.ack();
        });
        await send(adapter, queue, 'job', 1);
        await send(adapter, queue, 'job', 2);
        await waitFor(() => consumer.received.length > 0, 'a job to be delivered');

        const closing = Promise.resolve(adapter.close()).then(() => {
          closed = true;
        });
        await pause(QUIET);
        assert.equal(closed, false, 'Closed while a delivery was in progress');

        gate.open();
        await closing;
        await pause(QUIET);
        assert.equal(consumer.received.length, 1, 'A job was delivered after the adapter was closed');
        consumer.check();
      } finally {
        gate.open();
        if (!closed) {
          await adapter.close();
        }
      }
    },
  },
  {
    name: 'can be closed without having been used',
    run: async (createAdapter) => {
      await createAdapter().close();
    },
  },
];
