/* eslint-disable @typescript-eslint/no-explicit-any */
import { JobOf, JobTarget } from './definition.js';
import { AbstractJobProcessor } from './processor.js';

/**
 * Gives a method of a processor the jobs of a kind: those of a definition, with their data
 * validated and typed, or those of a queue and a name
 *
 *   @Process(confirmation)
 *   async confirm(job: JobOf<typeof confirmation>) {}
 */
export function Process<D extends JobTarget>(target: D) {
  return <This extends AbstractJobProcessor>(
    // `any` for what the broker gives: a method may ask for the job of its own adapter
    _method: (this: This, job: JobOf<D, any>) => unknown,
    context: ClassMethodDecoratorContext<This>,
  ) => {
    context.addInitializer(function () {
      // Read from the instance: another decorator may have replaced the method
      const method = this[context.name as keyof This] as (job: JobOf<D>) => unknown;
      this.addHandler({
        queue: target.queue,
        name: target.name,
        schema: target.data,
        handle: (job) => method.call(this, job as JobOf<D>),
      });
    });
  };
}
