import { Arguments, CommandBuilder } from '@alliage/framework';
import { AbstractProcess } from '@alliage/process-manager';

import { QueueWorker } from '../worker.js';

export const WORK_PROCESS_NAME = 'queue:work';

/**
 * Processes the jobs of the queues until it is shut down
 */
export class WorkProcess extends AbstractProcess {
  private keepAlive?: NodeJS.Timeout;

  constructor(private worker: QueueWorker) {
    super();
  }

  getName = () => WORK_PROCESS_NAME;

  configure(config: CommandBuilder) {
    config.addArgument('queues', {
      describe: 'The queues to work on, separated by commas: every queue with a processor by default',
      type: 'string',
      default: '',
    });
  }

  async execute(args: Arguments) {
    await this.worker.start(
      args
        .get('queues')
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== ''),
    );
    // An adapter may hold nothing that keeps Node.js running while it waits for jobs
    this.keepAlive = setInterval(() => {}, 2 ** 31 - 1);
    return this.waitToBeShutdown();
  }

  // The adapter is closed, and the jobs in progress waited for, by the module: as for the
  // queues of every other process
  async terminate() {
    clearInterval(this.keepAlive);
  }
}
