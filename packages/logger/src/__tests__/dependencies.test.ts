import { ServiceContainer } from '@alliage/di';
import { describe, it, expect } from 'vitest';

import { logger } from '../dependencies';
import { Logger } from '../logger';
import { LoggerFactory } from '../logger-factory';

describe('logger/dependencies', () => {
  describe('#logger', () => {
    it('should inject a logger of the given scope, made by the one factory', () => {
      class Consumer {
        constructor(public log: Logger) {}
      }
      const serviceContainer = new ServiceContainer();
      serviceContainer.registerService('logger_factory', LoggerFactory);
      serviceContainer.registerService('orders', Consumer, [logger('app.orders')]);
      serviceContainer.registerService('payments', Consumer, [logger('app.payments')]);

      const [orders, payments] = serviceContainer.getAllInstancesOf(Consumer);

      expect(orders.log).toBeInstanceOf(Logger);
      expect(orders.log.getScope()).toEqual('app.orders');
      expect(payments.log.getScope()).toEqual('app.payments');
    });
  });
});
