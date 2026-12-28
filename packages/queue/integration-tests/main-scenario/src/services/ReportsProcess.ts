import { instanceOf } from '@alliage/di';
import { AbstractProcess } from '@alliage/process-manager';
import { MemoryQueueAdapter, Queue, QueueManager, QueueWorker, queue } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import { report } from '../jobs.js';

import Outbox from './Outbox.js';
import ReportProcessor from './ReportProcessor.js';

/**
 * Sends the reports the listener of the scenario acts on, and processes them itself
 */
@Service('reports_process', [
  queue('reports'),
  queue('emails'),
  instanceOf(QueueManager),
  instanceOf(QueueWorker),
  instanceOf(Outbox),
  instanceOf(ReportProcessor),
])
export default class ReportsProcess extends AbstractProcess {
  constructor(
    private reports: Queue<'reports'>,
    private emails: Queue<'emails'>,
    private manager: QueueManager,
    private worker: QueueWorker,
    private outbox: Outbox,
    private processor: ReportProcessor,
  ) {
    super();
  }

  getName() {
    return 'reports';
  }

  async execute() {
    const refused = async (send: () => Promise<string>) => {
      try {
        await send();
      } catch (error) {
        process.stdout.write(`[refused] ${(error as Error).message}\n`);
      }
    };

    await this.worker.start();
    process.stdout.write(`[sent] ${await this.reports.send(report, { title: 'sales' })}\n`);
    await this.reports.send(report, { title: 'scheduled' });
    // More of them than the queue builds at the same time
    for (const title of ['slow-1', 'slow-2', 'slow-3']) {
      await this.reports.send(report, { title, duration: 60 });
    }
    // Refused more often than the queue retries a job
    await this.reports.send(report, { title: 'limited', rateLimited: 4 });
    await this.reports.send(report, { title: 'blocked' });
    await this.reports.send(report, { title: 'unaudited' });
    await this.reports.send(report, { title: 'jinxed' });
    // No method of the queue takes it, and none takes the jobs the others do not name
    await this.reports.send('archive', { year: 2024 });
    await this.emails.send('digest', { week: 12 });

    // The queue of another definition
    await refused(() => this.emails.send(report as never, { title: 'misrouted' } as never));
    await refused(() => this.reports.send(report, { title: 'yesterday' }, { delay: -1 }));
    // Valid as it is sent, not as the listener leaves it
    await refused(() => this.reports.send(report, { title: 'tampered' }));

    // Where the memory adapter keeps what failed for good
    const rejected = (this.manager.getAdapter() as MemoryQueueAdapter).getRejectedJobs();
    // sales, scheduled and the digest once, the slow ones once each, limited five times,
    // unaudited and jinxed three times; blocked and the archive never reach a method
    while (this.outbox.getLines().length < 17 || rejected.length < 4) {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    }
    process.stdout.write(`[concurrency] ${this.processor.getMostInProgress()} reports at most\n`);
    process.stdout.write(`${this.outbox.getLines().sort().join('\n')}\n`);
    process.stdout.write(
      `${rejected
        .map(
          (job) =>
            `[rejected] ${job.queue} ${JSON.parse(job.payload).name} #${job.attempt}: ${job.error.message}`,
        )
        .sort()
        .join('\n')}\n`,
    );
    return true;
  }
}
