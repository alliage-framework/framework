import { instanceOf } from '@alliage/di';
import { Logger, logger } from '@alliage/logger';
import { AbstractJobProcessor, Job, JobOf, MemoryJob, Process } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import { RateLimitedError } from '../errors.js';
import { report } from '../jobs.js';

import Outbox from './Outbox.js';

/**
 * Holds the methods of several kinds of jobs, of two queues
 */
@Service('report_processor', [instanceOf(Outbox), logger('reports')])
export default class ReportProcessor extends AbstractJobProcessor {
  private inProgress = 0;

  private mostInProgress = 0;

  constructor(
    private outbox: Outbox,
    private log: Logger,
  ) {
    super();
  }

  /**
   * The most reports that were ever built at the same time
   */
  getMostInProgress() {
    return this.mostInProgress;
  }

  @Process(report)
  async build(job: JobOf<typeof report, MemoryJob>) {
    const { title, requestedBy, duration, rateLimited } = job.data;
    this.inProgress += 1;
    this.mostInProgress = Math.max(this.mostInProgress, this.inProgress);
    // What the memory adapter keeps of the job: its own way of going native
    this.outbox.add(`build ${title} #${job.attempt} for ${requestedBy} (kept as #${job.native.attempt})`);
    // Whatever logs while a job is processed says which job it is
    this.log.info('Building a report', { title });
    try {
      await new Promise((resolve) => {
        setTimeout(resolve, duration);
      });
      if (job.attempt <= rateLimited) {
        throw new RateLimitedError(5);
      }
      if (title === 'jinxed') {
        throw new Error('Printer on fire');
      }
      // Given to the listeners of POST_PROCESS
      return `${title}.pdf`;
    } finally {
      this.inProgress -= 1;
    }
  }

  // A job of the other queue, taken by its name before the method that takes the others
  @Process({ queue: 'emails', name: 'digest' })
  sendDigest(job: Job) {
    this.outbox.add(`digest ${JSON.stringify(job.data)} #${job.attempt}`);
  }
}
