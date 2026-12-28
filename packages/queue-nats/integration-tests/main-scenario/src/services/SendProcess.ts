import { instanceOf, parameter } from '@alliage/di';
import { Arguments, CommandBuilder } from '@alliage/framework';
import { AbstractProcess } from '@alliage/process-manager';
import { Queue, queue } from '@alliage/queue';
import { NatsQueueAdapter, NatsSendOptions } from '@alliage/queue-nats';
import { Service } from '@alliage/service-loader';
import { jetstreamManager } from '@nats-io/jetstream';

import { welcome } from '../jobs.js';

/**
 * Sends jobs and ends: something else processes them
 */
@Service('send_process', [
  queue('emails'),
  instanceOf(NatsQueueAdapter),
  parameter('queue-nats.stream' as string),
])
export default class SendProcess extends AbstractProcess {
  constructor(
    private emails: Queue<'emails'>,
    private adapter: NatsQueueAdapter,
    private stream: string,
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
      // The headers a job is sent with are still there at its second attempt
      const native: NatsSendOptions = { headers: { Tenant: 'globex' } };
      await this.emails.send(welcome, { to: 'ringo', failures: 1 }, { native });
      return true;
    }
    if (args.get('kind') === 'plain') {
      // Plain NATS, on the subject of the queue: a message that says nothing of the job it is
      const connection = await this.adapter.getConnection();
      connection.publish(this.adapter.getSubject('emails'), JSON.stringify({ event: 'signup' }));
      await connection.flush();
      return true;
    }

    await this.emails.send(welcome, { to: 'jane' });
    await this.emails.send(welcome, { to: 'john', failures: 1 });
    // Options of JetStream, which the queue module knows nothing of
    const native: NatsSendOptions = { msgID: 'welcome-vip', headers: { Tenant: 'acme' } };
    await this.emails.send(welcome, { to: 'vip' }, { native });
    // The server has a message of that id already: it does not keep this one
    await this.emails.send(welcome, { to: 'vip' }, { native });

    // The connection of the NATS client itself, for what the queue module does not offer
    const manager = await jetstreamManager(await this.adapter.getConnection());
    const { state } = await manager.streams.info(this.stream);
    process.stdout.write(`sent 4 jobs: ${state.messages} waiting in JetStream\n`);
    return true;
  }
}
