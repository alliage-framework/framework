/* eslint-disable max-classes-per-file */
import { describe, it, expectTypeOf } from 'vitest';
import { z } from 'zod';

import { Process } from '../decorations.js';
import { JobInput, JobOf, defineJob } from '../definition.js';
import { queue } from '../dependencies.js';
import { Job } from '../job.js';
import { AbstractJobProcessor } from '../processor.js';
import { Queue } from '../queue.js';

// What the compiler accepts and refuses for a job that is declared once: nothing here runs
describe('queue/typed jobs', () => {
  const confirmation = defineJob({
    queue: 'emails',
    name: 'confirmation',
    data: z.object({ orderId: z.string(), placedAt: z.coerce.date(), copies: z.number().default(1) }),
  });
  const report = defineJob({ queue: 'reports', name: 'monthly', data: z.object({ month: z.number() }) });

  describe('defineJob', () => {
    it('should keep the queue and the name as they are written', () => {
      expectTypeOf(confirmation.queue).toEqualTypeOf<'emails'>();
      expectTypeOf(confirmation.name).toEqualTypeOf<'confirmation'>();
    });

    it('should give the data a job is sent with: what the schema accepts', () => {
      expectTypeOf<JobInput<typeof confirmation>>().toEqualTypeOf<{
        orderId: string;
        placedAt: unknown;
        copies?: number | undefined;
      }>();
    });

    it('should give the job a method receives: what the schema returns', () => {
      expectTypeOf<JobOf<typeof confirmation>['data']>().toEqualTypeOf<{
        orderId: string;
        placedAt: Date;
        copies: number;
      }>();
      expectTypeOf<JobOf<typeof confirmation, { broker: true }>['native']>().toEqualTypeOf<{
        broker: true;
      }>();
    });

    it('should refuse a definition without a schema', () => {
      // @ts-expect-error the data of a job is what a definition is for
      defineJob({ queue: 'emails', name: 'confirmation' });
      // @ts-expect-error not a schema
      defineJob({ queue: 'emails', name: 'confirmation', data: { orderId: 'string' } });
    });
  });

  describe('Queue#send', () => {
    const emails = {} as Queue<'emails'>;
    const anyQueue = {} as Queue;

    it('should take the data of the definition', () => {
      expectTypeOf(emails.send(confirmation, { orderId: 'a', placedAt: new Date() })).toEqualTypeOf<
        Promise<string>
      >();
      emails.send(confirmation, { orderId: 'a', placedAt: '2020-01-01', copies: 2 }, { delay: 1000 });
    });

    it('should refuse data that does not match the definition', () => {
      // @ts-expect-error a number is not an order id
      emails.send(confirmation, { orderId: 42, placedAt: new Date() });
      // @ts-expect-error the date is missing
      emails.send(confirmation, { orderId: 'a' });
      // @ts-expect-error no such property
      emails.send(confirmation, { orderId: 'a', placedAt: new Date(), urgent: true });
      // @ts-expect-error a job of a definition has data
      emails.send(confirmation);
    });

    it('should refuse a job of another queue, when the queue says which one it is', () => {
      // @ts-expect-error the monthly report goes through "reports"
      emails.send(report, { month: 1 });
      // A queue typed without its name takes any: the mistake is then found when it runs
      anyQueue.send(report, { month: 1 });
    });

    it('should still send a job that nothing describes, by its name', () => {
      emails.send('newsletter', { anything: true });
      emails.send('cleanup');
    });

    it('should be typed with its name by the queue() dependency', () => {
      expectTypeOf(queue('emails')).toMatchTypeOf<{ type: string }>();
      const injected = {} as ReturnType<ReturnType<typeof queue<'emails'>>['derive']>;
      expectTypeOf(injected).toEqualTypeOf<Queue<'emails'>>();
    });
  });

  describe('@Process', () => {
    it('should accept a method that takes the job of the definition', () => {
      class Processor extends AbstractJobProcessor {
        @Process(confirmation)
        confirm(job: JobOf<typeof confirmation>) {
          expectTypeOf(job.data.placedAt).toEqualTypeOf<Date>();
          expectTypeOf(job.name).toEqualTypeOf<string>();
        }

        // With what its own adapter gives for a job
        @Process(report)
        async build(job: JobOf<typeof report, { updateProgress(value: number): void }>) {
          job.native.updateProgress(job.data.month);
        }

        // Without the job
        @Process(confirmation)
        ping() {}
      }
      expectTypeOf(Processor).toBeConstructibleWith();
    });

    it('should refuse a method written for other data', () => {
      class Processor extends AbstractJobProcessor {
        // @ts-expect-error the data of a confirmation has no month
        @Process(confirmation)
        confirm(_job: Job<{ month: number }>) {}

        // @ts-expect-error a method written for the monthly report
        @Process(confirmation)
        build(_job: JobOf<typeof report>) {}
      }
      expectTypeOf(Processor).toBeConstructibleWith();
    });

    it('should give unknown data to a method of a queue and a name that nothing describes', () => {
      class Processor extends AbstractJobProcessor {
        @Process({ queue: 'emails', name: 'newsletter' })
        send(_job: Job<unknown>) {}

        @Process({ queue: 'emails' })
        others(job: JobOf<{ queue: 'emails' }>) {
          expectTypeOf(job.data).toEqualTypeOf<unknown>();
        }
      }
      expectTypeOf(Processor).toBeConstructibleWith();
    });

    it('should only decorate the methods of a job processor', () => {
      class NotAProcessor {
        // @ts-expect-error not a job processor
        @Process(confirmation)
        confirm(_job: JobOf<typeof confirmation>) {}
      }
      expectTypeOf(NotAProcessor).toBeConstructibleWith();
    });
  });
});
