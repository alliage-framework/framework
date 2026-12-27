/* eslint-disable max-classes-per-file */
import { describe, it, expect } from 'vitest';
import { z } from 'zod';

import { Process } from '../decorations';
import { defineJob } from '../definition';
import { Job } from '../job';
import { AbstractJobProcessor } from '../processor';

describe('queue/decorations', () => {
  describe('@Process', () => {
    const data = z.object({ to: z.string() });
    const welcome = defineJob({ queue: 'emails', name: 'welcome', data });
    const job = { id: '1', name: 'welcome', data: { to: 'jane' }, attempt: 1, queue: 'emails' } as Job;

    it('should give a method the jobs of a definition, with its schema', () => {
      class Processor extends AbstractJobProcessor {
        suffix = '!';

        @Process(welcome)
        greet(received: Job<{ to: string }>) {
          return `Welcome ${received.data.to}${this.suffix}`;
        }
      }
      const [handler, ...others] = new Processor().getHandlers();

      expect(others).toEqual([]);
      expect(handler).toEqual({
        queue: 'emails',
        name: 'welcome',
        schema: data,
        handle: expect.any(Function),
      });
      // Called on its processor
      expect(handler.handle(job)).toEqual('Welcome jane!');
    });

    it('should give a method the jobs of a queue and a name, or those no other method names', () => {
      class Processor extends AbstractJobProcessor {
        @Process({ queue: 'emails', name: 'reminder' })
        remind() {}

        @Process({ queue: 'emails' })
        others() {}

        @Process({ queue: 'reports' })
        @Process({ queue: 'reports', name: 'monthly' })
        report() {}

        notAHandler() {}
      }

      expect(
        new Processor()
          .getHandlers()
          .map(({ queue, name, schema }) => `${queue} ${name ?? '(the others)'} ${schema}`)
          .sort(),
      ).toEqual([
        'emails (the others) undefined',
        'emails reminder undefined',
        'reports (the others) undefined',
        'reports monthly undefined',
      ]);
    });

    it('should give each instance its own handlers', () => {
      class Processor extends AbstractJobProcessor {
        constructor(private label: string) {
          super();
        }

        @Process(welcome)
        greet() {
          return this.label;
        }
      }
      const [first, second] = [new Processor('first'), new Processor('second')];

      expect(first.getHandlers()).toHaveLength(1);
      expect(first.getHandlers()[0].handle(job)).toEqual('first');
      expect(second.getHandlers()[0].handle(job)).toEqual('second');
    });

    it('should call the method another decorator left on the processor', () => {
      const shout = (method: (job: Job) => string) =>
        function replaced(this: unknown, received: Job) {
          return method.call(this, received).toUpperCase();
        };
      class Processor extends AbstractJobProcessor {
        @shout
        @Process(welcome)
        greet(received: Job<{ to: string }>) {
          return `Welcome ${received.data.to}`;
        }
      }

      expect(new Processor().getHandlers()[0].handle(job)).toEqual('WELCOME JANE');
    });
  });
});
