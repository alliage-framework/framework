import { instanceOf } from '@alliage/di';
import { AbstractProcess } from '@alliage/process-manager';
import { Queue, QueueWorker, queue } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import Outbox from './Outbox.js';

/**
 * Sends jobs and processes them itself: with the memory adapter, they do not leave the process
 */
@Service('inline_process', [queue('emails'), instanceOf(QueueWorker), instanceOf(Outbox)])
export default class InlineProcess extends AbstractProcess {
  constructor(
    private emails: Queue,
    private worker: QueueWorker,
    private outbox: Outbox,
  ) {
    super();
  }

  getName() {
    return 'inline';
  }

  async execute() {
    await this.worker.start();
    await this.emails.send('welcome', { to: 'jane' });
    await this.emails.send('welcome', { to: 'john', failures: 1 });
    await this.emails.send('welcome', { to: 'nobody', failures: 5 });
    await this.emails.send('welcome', { to: 'invalid', invalid: true });
    await this.emails.send('newsletter', { sentAt: new Date(0) }, { delay: 20 });

    // jane once, john twice, nobody three times, invalid once, the newsletter once
    while (this.outbox.getLines().length < 8) {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    }
    process.stdout.write(`${this.outbox.getLines().sort().join('\n')}\n`);
    return true;
  }
}
