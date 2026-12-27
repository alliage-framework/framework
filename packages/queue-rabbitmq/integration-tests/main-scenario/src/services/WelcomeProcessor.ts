import { AbstractJobProcessor, Job } from '@alliage/queue';
import { Service } from '@alliage/service-loader';
import type { ConsumeMessage } from 'amqplib';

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

  async process(job: Job<Welcome, ConsumeMessage>) {
    process.stdout.write(`[started] ${job.data.to} #${job.attempt} pid=${process.pid}\n`);
    await new Promise((resolve) => {
      setTimeout(resolve, job.data.duration ?? 0);
    });
    if (job.attempt <= (job.data.failures ?? 0)) {
      throw new Error('Mail server unreachable');
    }
    // What only the message of RabbitMQ knows
    process.stdout.write(
      `[processed] ${job.name} ${job.data.to} #${job.attempt} correlation=${job.native.properties.correlationId ?? 'none'}\n`,
    );
  }
}
