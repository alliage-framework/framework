import { AbstractJobProcessor, JobOf, Process } from '@alliage/queue';
import { Service } from '@alliage/service-loader';
import type { JsMsg } from '@nats-io/jetstream';

import { welcome } from '../jobs.js';

/**
 * Writes what it processes, with the id of its own process: the one a test sends signals to
 */
@Service('welcome_processor')
export default class WelcomeProcessor extends AbstractJobProcessor {
  @Process(welcome)
  async sendWelcome(job: JobOf<typeof welcome, JsMsg>) {
    process.stdout.write(`[started] ${job.data.to} #${job.attempt} pid=${process.pid}\n`);
    await new Promise((resolve) => {
      setTimeout(resolve, job.data.duration);
    });
    if (job.attempt <= job.data.failures) {
      throw new Error('Mail server unreachable');
    }
    // What only the message of JetStream knows
    process.stdout.write(
      `[processed] ${job.name} ${job.data.to} #${job.attempt} tenant=${job.native.headers?.get('Tenant') || 'none'}\n`,
    );
  }
}
