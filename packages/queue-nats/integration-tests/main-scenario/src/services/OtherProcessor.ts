import { AbstractJobProcessor, Job, Process } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

/**
 * Takes the jobs of the "emails" queue that no other method names: what something else
 * than the application publishes
 */
@Service('other_processor')
export default class OtherProcessor extends AbstractJobProcessor {
  @Process({ queue: 'emails' })
  processOther(job: Job) {
    process.stdout.write(`[other] "${job.name}" ${JSON.stringify(job.data)} #${job.attempt}\n`);
  }
}
