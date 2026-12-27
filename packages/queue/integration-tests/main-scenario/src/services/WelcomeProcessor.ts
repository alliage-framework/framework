import { instanceOf } from '@alliage/di';
import { AbstractJobProcessor, JobOf, Process, UnrecoverableJobError } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import { welcome } from '../jobs.js';

import Outbox from './Outbox.js';

/**
 * Takes the "welcome" jobs of the "emails" queue, and fails when it is told to
 */
@Service('welcome_processor', [instanceOf(Outbox)])
export default class WelcomeProcessor extends AbstractJobProcessor {
  constructor(private outbox: Outbox) {
    super();
  }

  @Process(welcome)
  sendWelcome(job: JobOf<typeof welcome>) {
    this.outbox.add(`welcome ${job.data.to} #${job.attempt}`);
    if (job.data.invalid) {
      throw new UnrecoverableJobError('Invalid address');
    }
    // The default of the schema: the job was sent without it
    if (job.attempt <= job.data.failures) {
      throw new Error('Mail server unreachable');
    }
  }
}
