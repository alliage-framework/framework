import { fork, instanceOf } from '@alliage/di';
import { logger, Logger, LoggerFactory } from '@alliage/logger';
import { AbstractProcess } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

import OrderWorker from '../logging/OrderWorker.js';

/**
 * Logs at every level, with fields, from two branches running at the same time, then lets the
 * process manager exit
 */
@Service('log_process', [logger('app.orders'), instanceOf(LoggerFactory), instanceOf(OrderWorker)])
export default class LogProcess extends AbstractProcess {
  constructor(
    private log: Logger,
    private loggers: LoggerFactory,
    private worker: OrderWorker,
  ) {
    super();
  }

  getName() {
    return 'log';
  }

  async execute() {
    this.log.debug('Orders loading');
    this.log.info('Dropped by the processor');
    await Promise.all(
      ['first', 'second'].map((requestId) =>
        fork(async () => {
          this.loggers.bind({ requestId });
          await this.worker.work();
        }),
      ),
    );
    this.log.info('Order placed', { orderId: 1, user: { name: 'ada', password: 'secret' } });
    this.log.child({ step: 'payment' }).error('Payment failed', {
      error: Object.assign(new Error('Card declined'), { code: 'E_CARD' }),
    });
    return true;
  }
}
