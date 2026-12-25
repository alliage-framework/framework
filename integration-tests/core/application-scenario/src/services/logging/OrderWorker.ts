import { logger, Logger } from '@alliage/logger';
import { Service } from '@alliage/service-loader';

/**
 * A service like any other, built once: what it logs still carries the fields of the branch it
 * is called from
 */
@Service('order_worker', [logger('app.worker')])
export default class OrderWorker {
  constructor(private log: Logger) {}

  async work() {
    await new Promise((resolve) => setImmediate(resolve));
    this.log.info('Order prepared');
  }
}
