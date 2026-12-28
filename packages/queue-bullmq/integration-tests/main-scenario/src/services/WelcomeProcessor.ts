import { instanceOf } from '@alliage/di';
import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import { BullMQQueueAdapter } from '@alliage/queue-bullmq';
import { Service } from '@alliage/service-loader';
import type { Job as BullMQJob } from 'bullmq';

import { welcome } from '../jobs.js';

/**
 * Writes what it processes, with the id of its own process: the one a test sends signals to
 */
@Service('welcome_processor', [instanceOf(BullMQQueueAdapter)])
export default class WelcomeProcessor extends AbstractJobProcessor {
  private described = false;

  constructor(private adapter: BullMQQueueAdapter) {
    super();
  }

  @Process(welcome)
  async sendWelcome(job: JobOf<typeof welcome, BullMQJob>) {
    if (!this.described) {
      this.described = true;
      // The worker of BullMQ itself, and what the job of BullMQ was added with
      const { name, concurrency, lockDuration } = this.adapter.getWorker('emails')!.opts;
      const { removeOnComplete, removeOnFail } = job.native.opts;
      process.stdout.write(
        `[native] worker=${name} concurrency=${concurrency} lockDuration=${lockDuration} removeOnComplete=${removeOnComplete} removeOnFail=${removeOnFail}\n`,
      );
    }
    process.stdout.write(`[started] ${job.data.to} #${job.attempt} pid=${process.pid}\n`);
    await new Promise((resolve) => {
      setTimeout(resolve, job.data.duration);
    });
    if (job.attempt <= job.data.failures) {
      throw new Error('Mail server unreachable');
    }
    // What only BullMQ knows about the job
    process.stdout.write(
      `[processed] ${job.name} ${job.data.to} #${job.attempt} priority=${job.native.opts.priority ?? 'none'}\n`,
    );
  }
}
