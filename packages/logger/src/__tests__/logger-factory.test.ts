import { fork } from '@alliage/di';
import { z } from 'zod';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { schema } from '../config';
import { Logger } from '../logger';
import { LoggerFactory } from '../logger-factory';
import { AbstractLogProcessor } from '../processor';
import { LogRecord } from '../record';
import { REDACTED } from '../redact';
import {
  AbstractLogTransport,
  TransportParamsValidationError,
  UnknownTransportError,
} from '../transport';

class MemoryTransport extends AbstractLogTransport {
  records: LogRecord[][] = [];

  flush = vi.fn();

  constructor(private name = 'memory') {
    super();
  }

  getName() {
    return this.name;
  }

  getParamsSchema() {
    return z.strictObject({ flushes: z.boolean().default(true) });
  }

  createWriter({ flushes }: { flushes: boolean }) {
    const records: LogRecord[] = [];
    this.records.push(records);
    return {
      write: (record: LogRecord) => {
        records.push(record);
      },
      ...(flushes ? { flush: this.flush } : {}),
    };
  }
}

const NOW = 1700000000000;

describe('logger/logger-factory', () => {
  let loggers: LoggerFactory;
  let transport: MemoryTransport;
  const configure = (
    config: z.input<typeof schema> = {},
    processors: AbstractLogProcessor[] = [],
  ) =>
    loggers.configure(
      schema.parse({ level: 'trace', transports: [{ type: 'memory' }], ...config }),
      [transport, new MemoryTransport('other')],
      processors,
    );
  const written = (index = 0) =>
    transport.records[index].map(({ level, scope, message }) => `${level} ${scope} ${message}`);

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    loggers = new LoggerFactory();
    transport = new MemoryTransport();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('#getLogger', () => {
    it('should create a logger of the given scope', () => {
      const logger = loggers.getLogger('app.orders');

      expect(logger).toBeInstanceOf(Logger);
      expect(logger.getScope()).toEqual('app.orders');
    });
  });

  describe('#configure', () => {
    it('should write a record with its time, level, scope, message and fields', () => {
      configure();

      loggers.getLogger('app').child({ tenant: 'acme' }).info('Order placed', { orderId: 1 });
      loggers.getLogger('app').warn('No field');

      expect(loggers.isConfigured()).toBe(true);
      expect(transport.records).toEqual([
        [
          {
            time: NOW,
            level: 'info',
            scope: 'app',
            message: 'Order placed',
            fields: { tenant: 'acme', orderId: 1 },
          },
          { time: NOW, level: 'warn', scope: 'app', message: 'No field', fields: {} },
        ],
      ]);
    });

    it('should keep what is logged before, and write it with the time it was logged at', () => {
      const logger = loggers.getLogger('app');

      expect(loggers.isConfigured()).toBe(false);
      expect(logger.isLevelEnabled('trace')).toBe(true);

      logger.info('First');
      vi.advanceTimersByTime(50);
      logger.trace('Second');
      vi.advanceTimersByTime(50);
      configure({ level: 'info' });
      logger.info('Third');

      expect(transport.records[0]).toEqual([
        expect.objectContaining({ message: 'First', time: NOW }),
        expect.objectContaining({ message: 'Third', time: NOW + 100 }),
      ]);
    });

    it('should not write twice what was kept', () => {
      loggers.getLogger('app').info('First');
      configure();
      configure();

      expect(transport.records).toEqual([[expect.objectContaining({ message: 'First' })], []]);
    });

    it('should only log from the configured level, or from the one of the closest scope', () => {
      const log = (scope: string) => {
        const logger = loggers.getLogger(scope);
        logger.debug('debug');
        logger.info('info');
        logger.warn('warn');
        return logger;
      };
      configure({
        level: 'info',
        scopes: { 'rest-api.validation': 'debug', 'rest-api': 'warn', webserver: 'silent' },
      });

      expect(log('app').isLevelEnabled('debug')).toBe(false);
      expect(log('rest-api').isLevelEnabled('warn')).toBe(true);
      expect(log('rest-api.errors').isLevelEnabled('info')).toBe(false);
      expect(log('rest-api.validation.body').isLevelEnabled('debug')).toBe(true);
      expect(log('rest-api-client').isLevelEnabled('info')).toBe(true);
      expect(log('webserver.request').isLevelEnabled('fatal')).toBe(false);

      expect(written()).toEqual([
        'info app info',
        'warn app warn',
        'warn rest-api warn',
        'warn rest-api.errors warn',
        'debug rest-api.validation.body debug',
        'info rest-api.validation.body info',
        'warn rest-api.validation.body warn',
        'info rest-api-client info',
        'warn rest-api-client warn',
      ]);
    });

    it('should give each transport what its level and its scopes allow', () => {
      configure({
        transports: [
          { type: 'memory' },
          { type: 'memory', level: 'warn' },
          { type: 'memory', scopes: { only: ['app', 'rest-api.validation'] } },
          { type: 'memory', scopes: { except: ['app.orders'] } },
          { type: 'memory', scopes: { only: ['app'], except: ['app.orders'] }, level: 'silent' },
        ],
      });

      ['app', 'app.orders', 'rest-api', 'rest-api.validation'].forEach((scope) => {
        loggers.getLogger(scope).info('info');
        loggers.getLogger(scope).error('error');
      });

      expect(written(0)).toHaveLength(8);
      expect(written(1)).toEqual([
        'error app error',
        'error app.orders error',
        'error rest-api error',
        'error rest-api.validation error',
      ]);
      expect(written(2)).toEqual([
        'info app info',
        'error app error',
        'info app.orders info',
        'error app.orders error',
        'info rest-api.validation info',
        'error rest-api.validation error',
      ]);
      expect(written(3)).toEqual([
        'info app info',
        'error app error',
        'info rest-api info',
        'error rest-api error',
        'info rest-api.validation info',
        'error rest-api.validation error',
      ]);
      expect(written(4)).toEqual([]);
    });

    it('should give a transport the rest of its entry, validated by its schema', () => {
      const createWriter = vi.spyOn(transport, 'createWriter');

      configure({
        transports: [
          { type: 'memory', level: 'info', scopes: {}, flushes: false },
          { type: 'memory' },
        ],
      });

      expect(createWriter).toHaveBeenNthCalledWith(1, { flushes: false });
      expect(createWriter).toHaveBeenNthCalledWith(2, { flushes: true });
    });

    it('should reject a transport that does not exist', () => {
      expect(() => configure({ transports: [{ type: 'unknown' }] })).toThrow(
        new UnknownTransportError('unknown', ['memory', 'other']),
      );
      expect(loggers.isConfigured()).toBe(false);
    });

    it('should reject what the schema of the transport does not accept', () => {
      let error: any;
      try {
        configure({ transports: [{ type: 'memory', flushes: 'yes', unknown: 1 }] });
      } catch (e) {
        error = e;
      }

      expect(error).toBeInstanceOf(TransportParamsValidationError);
      expect(error.transportName).toEqual('memory');
      expect(error.errors.map(({ path }: { path: string[] }) => path)).toEqual([['flushes'], []]);
    });

    it('should add the configured fields to every record, under those of the logger', () => {
      configure({ fields: { service: 'shop', region: 'eu' } });

      loggers.getLogger('app').info('Order placed', { region: 'us' });

      expect(transport.records[0][0].fields).toEqual({ service: 'shop', region: 'us' });
    });

    it('should hide the configured paths', () => {
      const user = { name: 'ada', password: 'secret' };
      configure({ redact: ['user.password', '*.token', 'missing.path'] });

      loggers.getLogger('app').info('Logged in', { user, session: { token: 'abc' } });

      expect(transport.records[0][0].fields).toEqual({
        user: { name: 'ada', password: REDACTED },
        session: { token: REDACTED },
      });
      expect(user.password).toEqual('secret');
    });

    it('should let the processors change and drop the records, before hiding anything', () => {
      class Rename extends AbstractLogProcessor {
        process(record: LogRecord) {
          return { ...record, scope: 'renamed', level: 'error' as const };
        }
      }
      class Enrich extends AbstractLogProcessor {
        process(record: LogRecord) {
          return record.message === 'Dropped'
            ? null
            : { ...record, fields: { ...record.fields, seen: record.scope, password: 'secret' } };
        }
      }
      const last = { process: vi.fn((record: LogRecord) => record) };
      configure(
        {
          fields: { service: 'shop' },
          redact: ['password'],
          transports: [{ type: 'memory', scopes: { only: ['renamed'] }, level: 'error' }],
        },
        [new Rename(), new Enrich(), last],
      );

      loggers.getLogger('app').info('Kept');
      loggers.getLogger('app').info('Dropped');

      expect(transport.records[0]).toEqual([
        {
          time: NOW,
          level: 'error',
          scope: 'renamed',
          message: 'Kept',
          fields: { service: 'shop', seen: 'renamed', password: REDACTED },
        },
      ]);
      expect(last.process).toHaveBeenCalledTimes(1);
    });
  });

  describe('#bind', () => {
    it('should add fields to the records of every scope, under those of the logger', () => {
      configure();
      loggers.bind({ requestId: 'r1', step: 'bound' });
      loggers.bind({ userId: 'u1' });

      loggers.getLogger('app').info('First');
      loggers.getLogger('webserver').child({ step: 'child' }).info('Second', { userId: 'u2' });

      expect(transport.records[0].map(({ fields }) => fields)).toEqual([
        { requestId: 'r1', step: 'bound', userId: 'u1' },
        { requestId: 'r1', step: 'child', userId: 'u2' },
      ]);
    });

    it('should keep what is bound in a branch in that branch', async () => {
      configure();
      const logger = loggers.getLogger('app');
      loggers.bind({ service: 'shop' });

      await Promise.all(
        ['r1', 'r2'].map((requestId) =>
          fork(async () => {
            loggers.bind({ requestId });
            // The other branch binds its own before this one logs
            await Promise.resolve();
            logger.info('In a branch');
          }),
        ),
      );
      logger.info('Outside');

      expect(transport.records[0].map(({ fields }) => fields)).toEqual([
        { service: 'shop', requestId: 'r1' },
        { service: 'shop', requestId: 'r2' },
        { service: 'shop' },
      ]);
    });
  });

  describe('#setLevel', () => {
    it('should change the level of everything, or of a scope and what is under it', () => {
      configure({ level: 'info', scopes: { webserver: 'warn' } });
      const app = loggers.getLogger('app');
      const request = loggers.getLogger('webserver.request');

      expect([app.isLevelEnabled('debug'), request.isLevelEnabled('info')]).toEqual([false, false]);

      loggers.setLevel('debug');
      loggers.setLevel('info', 'webserver');
      loggers.setLevel('trace', 'webserver.request');

      expect(app.isLevelEnabled('debug')).toBe(true);
      expect(loggers.isLevelEnabled('debug', 'webserver')).toBe(false);
      expect(loggers.isLevelEnabled('info', 'webserver')).toBe(true);
      expect(request.isLevelEnabled('trace')).toBe(true);

      loggers.setLevel('silent', 'webserver.request');

      expect(request.isLevelEnabled('fatal')).toBe(false);
    });
  });

  describe('#flush', () => {
    it('should wait for the writers that keep records', async () => {
      let flushed = false;
      transport.flush.mockImplementation(async () => {
        await Promise.resolve();
        flushed = true;
      });
      configure({ transports: [{ type: 'memory' }, { type: 'memory', flushes: false }] });

      await loggers.flush();

      expect(transport.flush).toHaveBeenCalledTimes(1);
      expect(flushed).toBe(true);
    });

    it('should have nothing to wait for before the configuration', async () => {
      await expect(loggers.flush()).resolves.toBeUndefined();
    });
  });
});
