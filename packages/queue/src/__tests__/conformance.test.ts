/* eslint-disable max-classes-per-file */
import { describe, it, expect } from 'vitest';

import {
  AbstractQueueAdapter,
  AdapterSendOptions,
  ConsumeOptions,
  DeliveryHandler,
  JobPayload,
  MemoryQueueAdapter,
} from '../adapter';
import { adapterConformanceCases } from '../conformance';

describe('queue/conformance', () => {
  describe('adapterConformanceCases', () => {
    // The memory adapter is the reference: an adapter that does what the contract says
    it.each(adapterConformanceCases)('should pass an adapter that $name', async ({ run }) => {
      await run(() => new MemoryQueueAdapter());
    });

    // Each case is there for a mistake: here is one adapter for each, and the case that catches it
    const MISTAKES: [mistake: string, caughtBy: RegExp, create: () => AbstractQueueAdapter][] = [
      [
        'gives back the data it was given instead of what JSON makes of it',
        /delivers a job once/,
        () => {
          const sent = new Map<string, unknown>();
          return new (class extends MemoryQueueAdapter {
            send(queue: string, job: JobPayload, options: AdapterSendOptions) {
              const id = super.send(queue, job, options);
              sent.set(id, job.data);
              return id;
            }

            consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume(queue, options, (delivery) =>
                handle({
                  ...delivery,
                  job: { ...delivery.job, data: sent.get(delivery.job.id) },
                }),
              );
            }
          })();
        },
      ],
      [
        'delivers a job twice',
        /delivers a job once/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume(queue, options, async (delivery) => {
                await handle(delivery);
                await handle(delivery);
              });
            }
          })(),
      ],
      [
        'cannot acknowledge a job',
        /delivers a job once/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume(queue, options, (delivery) =>
                handle({
                  ...delivery,
                  ack: () => {
                    throw new Error('not acknowledged');
                  },
                }),
              );
            }
          })(),
      ],
      [
        'forgets the jobs sent to a queue nothing consumes yet',
        /sent before the queue was consumed/,
        () => {
          const consumed = new Set<string>();
          return new (class extends MemoryQueueAdapter {
            send(queue: string, job: JobPayload, options: AdapterSendOptions) {
              return consumed.has(queue) ? super.send(queue, job, options) : 'lost';
            }

            consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              consumed.add(queue);
              super.consume(queue, options, handle);
            }
          })();
        },
      ],
      [
        'has one queue for everything',
        /keeps the jobs of each queue apart/,
        () =>
          new (class extends MemoryQueueAdapter {
            send(_queue: string, job: JobPayload, options: AdapterSendOptions) {
              return super.send('shared', job, options);
            }

            consume(_queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume('shared', options, handle);
            }
          })(),
      ],
      [
        'ignores the delay of a job',
        /does not deliver a delayed job before its delay/,
        () =>
          new (class extends MemoryQueueAdapter {
            send(queue: string, job: JobPayload, options: AdapterSendOptions) {
              return super.send(queue, job, { ...options, delay: 0 });
            }
          })(),
      ],
      [
        'does not count the attempts',
        /delivers a retried job again/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              let deliveries = 0;
              super.consume(queue, options, (delivery) => {
                deliveries += 1;
                return handle({
                  ...delivery,
                  job: { ...delivery.job, attempt: 1 },
                  // Or the case would never end
                  retry: (delay) => (deliveries < 3 ? delivery.retry(delay) : delivery.ack()),
                });
              });
            }
          })(),
      ],
      [
        'retries at once',
        /delivers a retried job again/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume(queue, options, (delivery) =>
                handle({ ...delivery, retry: () => delivery.retry(0) }),
              );
            }
          })(),
      ],
      [
        'delivers a rejected job again',
        /never delivers a rejected job again/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume(queue: string, options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume(queue, options, (delivery) =>
                handle({
                  ...delivery,
                  reject: () => (delivery.job.attempt < 2 ? delivery.retry(0) : delivery.ack()),
                }),
              );
            }
          })(),
      ],
      [
        'ignores the concurrency of a queue',
        /as its concurrency allows/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume(queue: string, _options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume(queue, { concurrency: 100 }, handle);
            }
          })(),
      ],
      [
        'processes one job at a time whatever the concurrency',
        /as its concurrency allows/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume(queue: string, _options: ConsumeOptions, handle: DeliveryHandler) {
              super.consume(queue, { concurrency: 1 }, handle);
            }
          })(),
      ],
      [
        'never delivers anything',
        /waits for the deliveries in progress/,
        () =>
          new (class extends MemoryQueueAdapter {
            consume() {}
          })(),
      ],
      [
        'does not wait for the deliveries in progress when it is closed',
        /waits for the deliveries in progress/,
        () =>
          new (class extends MemoryQueueAdapter {
            private closing?: Promise<void>;

            async close() {
              this.closing ??= super.close();
            }
          })(),
      ],
      [
        'goes on delivering once it is closed',
        /delivers nothing afterwards/,
        () => {
          const handlers = new Map<string, DeliveryHandler>();
          const waiting: [string, JobPayload][] = [];
          // Not the memory adapter, which stops by itself: one job at a time, never stopped
          return new (class extends AbstractQueueAdapter {
            private inProgress = Promise.resolve();

            getName = () => 'never-stops';

            send(queue: string, job: JobPayload) {
              waiting.push([queue, job]);
              this.deliver();
              return String(waiting.length);
            }

            consume(queue: string, _options: ConsumeOptions, handle: DeliveryHandler) {
              handlers.set(queue, handle);
              this.deliver();
            }

            close() {
              return this.inProgress;
            }

            private deliver() {
              this.inProgress = this.inProgress.then(async () => {
                const next = waiting.findIndex(([queue]) => handlers.has(queue));
                if (next !== -1) {
                  const [[queue, job]] = waiting.splice(next, 1);
                  await (handlers.get(queue) as DeliveryHandler)({
                    job: { ...job, id: '1', attempt: 1 },
                    native: undefined,
                    ack: () => {},
                    retry: () => {},
                    reject: () => {},
                  });
                  this.deliver();
                }
              });
            }
          })();
        },
      ],
    ];

    it.each(MISTAKES)('should catch an adapter that %s', async (_, caughtBy, create) => {
      const conformanceCase = adapterConformanceCases.find(({ name }) => caughtBy.test(name));

      // No need to wait long for what never comes
      await expect(conformanceCase!.run(create, 500)).rejects.toThrow();
    });

    it('should have a mistake for each case that can fail', () => {
      const covered = adapterConformanceCases.filter(({ name }) =>
        MISTAKES.some(([, caughtBy]) => caughtBy.test(name)),
      );

      expect(adapterConformanceCases.length - covered.length).toBe(1);
    });
  });
});
