import { instanceOf } from '@alliage/di';
import { Arguments, CommandBuilder } from '@alliage/framework';
import { AbstractProcess } from '@alliage/process-manager';
import { Queue, queue } from '@alliage/queue';
import { BullMQQueueAdapter, BullMQSendOptions } from '@alliage/queue-bullmq';
import { Service } from '@alliage/service-loader';

import { welcome } from '../jobs.js';

/**
 * Sends jobs and ends: something else processes them
 */
@Service('send_process', [queue('emails'), instanceOf(BullMQQueueAdapter)])
export default class SendProcess extends AbstractProcess {
  constructor(
    private emails: Queue<'emails'>,
    private adapter: BullMQQueueAdapter,
  ) {
    super();
  }

  getName() {
    return 'send';
  }

  configure(config: CommandBuilder) {
    config.addArgument('kind', { describe: 'What to send', type: 'string', default: 'batch' });
  }

  async execute(args: Arguments) {
    if (args.get('kind') === 'slow') {
      await this.emails.send(welcome, { to: 'slow', duration: 800 });
      return true;
    }
    if (args.get('kind') === 'broken') {
      await this.emails.send(welcome, { to: 'nobody', failures: 9 });
      return true;
    }

    await this.emails.send(welcome, { to: 'jane' });
    await this.emails.send(welcome, { to: 'john', failures: 1 });
    // An option of BullMQ, which the queue module knows nothing of
    const native: BullMQSendOptions = { priority: 1 };
    await this.emails.send(welcome, { to: 'vip' }, { native });

    // The queue of BullMQ itself, for what the queue module does not offer
    const counts = await (await this.adapter.getQueue('emails')).getJobCounts('waiting', 'prioritized');
    process.stdout.write(`sent 3 jobs: ${counts.waiting} waiting, ${counts.prioritized} with a priority\n`);
    return true;
  }
}
