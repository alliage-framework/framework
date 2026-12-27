import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import { Service } from '@alliage/service-loader';
import type { Job as BullMQJob } from 'bullmq';

import { welcome } from '../jobs.js';

/**
 * Writes what it processes, with the id of its own process: the one a test sends signals to
 */
@Service('welcome_processor')
export default class WelcomeProcessor extends AbstractJobProcessor {
  @Process(welcome)
  async sendWelcome(job: JobOf<typeof welcome, BullMQJob>) {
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
