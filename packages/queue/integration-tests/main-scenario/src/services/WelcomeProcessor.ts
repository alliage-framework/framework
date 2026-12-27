import { instanceOf } from '@alliage/di';
import { AbstractJobProcessor, Job, UnrecoverableJobError } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import Outbox from './Outbox.js';

interface Welcome {
  to: string;
  // How many attempts fail before one succeeds
  failures?: number;
  invalid?: boolean;
}

/**
 * Takes the "welcome" jobs of the "emails" queue, and fails when it is told to
 */
@Service('welcome_processor', [instanceOf(Outbox)])
export default class WelcomeProcessor extends AbstractJobProcessor<Welcome> {
  constructor(private outbox: Outbox) {
    super();
  }

  getQueueName() {
    return 'emails';
  }

  getJobNames = () => ['welcome'];

  process(job: Job<Welcome>) {
    this.outbox.add(`welcome ${job.data.to} #${job.attempt}`);
    if (job.data.invalid) {
      throw new UnrecoverableJobError('Invalid address');
    }
    if (job.attempt <= (job.data.failures ?? 0)) {
      throw new Error('Mail server unreachable');
    }
  }
}
