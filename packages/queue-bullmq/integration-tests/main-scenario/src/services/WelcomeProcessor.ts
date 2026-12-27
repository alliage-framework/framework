import { AbstractJobProcessor, Job } from '@alliage/queue';
import { Service } from '@alliage/service-loader';
import type { Job as BullMQJob } from 'bullmq';

interface Welcome {
  to: string;
  // How many attempts fail before one succeeds
  failures?: number;
  // How long the job takes, in milliseconds
  duration?: number;
}

/**
 * Writes what it processes, with the id of its own process: the one a test sends signals to
 */
@Service('welcome_processor')
export default class WelcomeProcessor extends AbstractJobProcessor<Welcome> {
  getQueueName() {
    return 'emails';
  }

  async process(job: Job<Welcome, BullMQJob>) {
    process.stdout.write(`[started] ${job.data.to} #${job.attempt} pid=${process.pid}\n`);
    await new Promise((resolve) => {
      setTimeout(resolve, job.data.duration ?? 0);
    });
    if (job.attempt <= (job.data.failures ?? 0)) {
      throw new Error('Mail server unreachable');
    }
    // What only BullMQ knows about the job
    process.stdout.write(
      `[processed] ${job.name} ${job.data.to} #${job.attempt} priority=${job.native.opts.priority ?? 'none'}\n`,
    );
  }
}
