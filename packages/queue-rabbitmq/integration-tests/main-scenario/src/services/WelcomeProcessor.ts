import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import { Service } from '@alliage/service-loader';
import type { ConsumeMessage } from 'amqplib';

import { welcome } from '../jobs.js';

/**
 * Writes what it processes, with the id of its own process: the one a test sends signals to
 */
@Service('welcome_processor')
export default class WelcomeProcessor extends AbstractJobProcessor {
  @Process(welcome)
  async sendWelcome(job: JobOf<typeof welcome, ConsumeMessage>) {
    process.stdout.write(`[started] ${job.data.to} #${job.attempt} pid=${process.pid}\n`);
    await new Promise((resolve) => {
      setTimeout(resolve, job.data.duration);
    });
    if (job.attempt <= job.data.failures) {
      throw new Error('Mail server unreachable');
    }
    // What only the message of RabbitMQ knows
    process.stdout.write(
      `[processed] ${job.name} ${job.data.to} #${job.attempt} correlation=${job.native.properties.correlationId ?? 'none'}\n`,
    );
  }
}
