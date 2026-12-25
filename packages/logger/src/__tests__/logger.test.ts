import { describe, it, expect, vi } from 'vitest';

import { Logger } from '../logger';
import { LoggerFactory } from '../logger-factory';

describe('logger/logger', () => {
  const factory = { log: vi.fn(), isLevelEnabled: vi.fn() };
  const logger = new Logger(factory as unknown as LoggerFactory, 'app.orders');

  it('should know its scope', () => {
    expect(logger.getScope()).toEqual('app.orders');
  });

  it.each(['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const)(
    'should log at the "%s" level under its scope',
    (level) => {
      logger[level]('Something happened', { orderId: 1 });
      logger[level]('Nothing more');

      expect(factory.log).toHaveBeenCalledWith(
        level,
        'app.orders',
        'Something happened',
        undefined,
        {
          orderId: 1,
        },
      );
      expect(factory.log).toHaveBeenCalledWith(
        level,
        'app.orders',
        'Nothing more',
        undefined,
        undefined,
      );
    },
  );

  it('should ask the factory whether a level is enabled for its scope', () => {
    factory.isLevelEnabled.mockReturnValueOnce(true);

    expect(logger.isLevelEnabled('debug')).toBe(true);
    expect(factory.isLevelEnabled).toHaveBeenCalledWith('debug', 'app.orders');
  });

  it('should create a logger of the same scope that adds its fields to each record', () => {
    const child = logger.child({ tenant: 'acme', step: 1 }).child({ step: 2 });

    child.info('Something happened', { orderId: 1 });

    expect(child).not.toBe(logger);
    expect(child.getScope()).toEqual('app.orders');
    expect(factory.log).toHaveBeenLastCalledWith(
      'info',
      'app.orders',
      'Something happened',
      { tenant: 'acme', step: 2 },
      { orderId: 1 },
    );
  });
});
