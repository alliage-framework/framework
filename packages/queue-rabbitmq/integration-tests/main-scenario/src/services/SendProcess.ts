import { instanceOf } from '@alliage/di';
import { Arguments, CommandBuilder } from '@alliage/framework';
import { AbstractProcess } from '@alliage/process-manager';
import { Queue, queue } from '@alliage/queue';
import { RabbitMQQueueAdapter, RabbitMQSendOptions } from '@alliage/queue-rabbitmq';
import { Service } from '@alliage/service-loader';

import { welcome } from '../jobs.js';

/**
 * Sends jobs and ends: something else processes them
 */
@Service('send_process', [queue('emails'), instanceOf(RabbitMQQueueAdapter)])
export default class SendProcess extends AbstractProcess {
  constructor(
    private emails: Queue<'emails'>,
    private adapter: RabbitMQQueueAdapter,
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

    if (args.get('kind') === 'retried') {
      // The options of amqplib a job is sent with are still there at its second attempt
      const native: RabbitMQSendOptions = { correlationId: 'order-7' };
      await this.emails.send(welcome, { to: 'ringo', failures: 1 }, { native });
      return true;
    }

    await this.emails.send(welcome, { to: 'jane' });
    await this.emails.send(welcome, { to: 'john', failures: 1 });
    // An option of amqplib, which the queue module knows nothing of
    const native: RabbitMQSendOptions = { correlationId: 'order-42' };
    await this.emails.send(welcome, { to: 'vip' }, { native });

    // The connection of amqplib itself, for what the queue module does not offer
    const channel = await (await this.adapter.getConnection()).createChannel();
    const { messageCount } = await channel.checkQueue('emails');
    await channel.close();
    process.stdout.write(`sent 3 jobs: ${messageCount} waiting in RabbitMQ\n`);
    return true;
  }
}
