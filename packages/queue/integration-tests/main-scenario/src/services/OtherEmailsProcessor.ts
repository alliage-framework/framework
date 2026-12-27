import { instanceOf } from '@alliage/di';
import { AbstractJobProcessor, Job, Process } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import Outbox from './Outbox.js';

/**
 * Takes the jobs of the "emails" queue that no other method names, whatever their data
 */
@Service('other_emails_processor', [instanceOf(Outbox)])
export default class OtherEmailsProcessor extends AbstractJobProcessor {
  constructor(private outbox: Outbox) {
    super();
  }

  @Process({ queue: 'emails' })
  sendOther(job: Job) {
    this.outbox.add(`${job.name} ${JSON.stringify(job.data)} #${job.attempt}`);
  }
}
