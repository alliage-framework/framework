import fs from 'node:fs';
import { instanceOf, ServiceContainer } from '@alliage/di';
import { Arguments, INITIALIZATION_CONTEXT } from '@alliage/framework';
import { EventManager, PostInitEvent, PreInitEvent } from '@alliage/lifecycle';
import { z } from 'zod';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';
import { AbstractLoggerEngine } from '../engine/abstract-engine';
import { PinoEngine } from '../engine/pino';
import { LoggerPostConfigureEvent, LoggerPreConfigureEvent } from '../events';
import { LoggerFactory } from '../logger-factory';
import { Narrator } from '../narrator';
import { AbstractLogProcessor } from '../processor';
import { LogRecord } from '../record';
import { AbstractLogTransport, ConsoleTransport, FileTransport } from '../transport';
import LoggerModule from '..';

describe('logger', () => {
  describe('LoggerModule', () => {
    // The module listens to the end of the process once, whatever the number of instances
    const exitListeners: (() => void)[] = [];
    vi.spyOn(process, 'on').mockImplementation((event: string | symbol, listener: any) => {
      if (event === 'exit') {
        exitListeners.push(listener);
      }
      return process;
    });
    let module: LoggerModule;
    let serviceContainer: ServiceContainer;
    let eventManager: EventManager;
    let records: LogRecord[];

    class MemoryTransport extends AbstractLogTransport {
      getName() {
        return 'memory';
      }

      getParamsSchema() {
        return z.strictObject({});
      }

      createWriter() {
        return {
          write: (record: LogRecord) => {
            records.push(record);
          },
        };
      }
    }
    class Stamp extends AbstractLogProcessor {
      process(record: LogRecord) {
        return { ...record, fields: { ...record.fields, stamped: true } };
      }
    }

    const createEvent = <E extends typeof PreInitEvent | typeof PostInitEvent>(
      Event: E,
      container = serviceContainer,
      context = INITIALIZATION_CONTEXT.RUN,
    ) =>
      new Event({
        serviceContainer: container,
        arguments: Arguments.create(),
        env: 'test',
        context,
      }) as InstanceType<E>;
    const written = () =>
      records.map(({ level, scope, message }) => `${level} ${scope} ${message}`);

    beforeEach(() => {
      module = new LoggerModule();
      records = [];
      eventManager = new EventManager();
      serviceContainer = new ServiceContainer();
      serviceContainer.addService('event_manager', eventManager);
      serviceContainer.registerService('memory_transport', MemoryTransport);
      serviceContainer.registerService('stamp', Stamp);
      serviceContainer.setParameter(
        CONFIG_NAME,
        schema.parse({ level: 'debug', transports: [{ type: 'memory' }] }),
      );
      module.provides.forEach(
        (provided) => provided.kind === 'service' && serviceContainer.register(provided),
      );
    });

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });

      it('should provide the factory, the engine and the built-in transports', () => {
        expect(module.provides.filter((provided) => provided.kind === 'service')).toEqual([
          { kind: 'service', name: 'logger_factory', ctor: LoggerFactory, dependencies: [] },
          { kind: 'service', name: 'logger_engine', ctor: PinoEngine, dependencies: [] },
          {
            kind: 'service',
            name: 'logger_console_transport',
            ctor: ConsoleTransport,
            dependencies: [instanceOf(AbstractLoggerEngine)],
          },
          {
            kind: 'service',
            name: 'logger_file_transport',
            ctor: FileTransport,
            dependencies: [instanceOf(AbstractLoggerEngine)],
          },
        ]);
        expect(serviceContainer.getInstanceOf(ConsoleTransport)).toBeInstanceOf(ConsoleTransport);
        expect(serviceContainer.getInstanceOf(AbstractLoggerEngine)).toBeInstanceOf(PinoEngine);
      });
    });

    describe('#getEventHandlers', () => {
      it('should handle the initialization and tell what the other modules do', () => {
        const handlers = module.getEventHandlers();

        expect(handlers.map(({ type }) => type)).toEqual([
          ...new Narrator().getEventHandlers().map(({ type }) => type),
          PreInitEvent.type,
          PostInitEvent.type,
        ]);
        expect(handlers.slice(-2)).toEqual([
          { type: PreInitEvent.type, listener: module.handlePreInit },
          { type: PostInitEvent.type, listener: module.handlePostInit },
        ]);
      });
    });

    describe('#handlePreInit / #handlePostInit', () => {
      it('should configure the factory with the transports and processors of the container', async () => {
        const loggers = serviceContainer.getInstanceOf(LoggerFactory);
        loggers.getLogger('app').info('Logged before the initialization');

        module.handlePreInit(createEvent(PreInitEvent));

        expect(loggers.isConfigured()).toBe(false);
        expect(records).toEqual([]);

        await module.handlePostInit(createEvent(PostInitEvent));
        loggers.getLogger('app').trace('Under the configured level');

        expect(loggers.isConfigured()).toBe(true);
        expect(written()).toEqual([
          'info app Logged before the initialization',
          'info lifecycle Script starting',
        ]);
        expect(records[1].fields).toEqual({ script: 'run', environment: 'test', stamped: true });
      });

      it('should let the listeners of PRE_CONFIGURE change the configuration, and tell when it is applied', async () => {
        const changed = schema.parse({ level: 'info', transports: [{ type: 'memory' }] });
        const order: string[] = [];
        eventManager.on(LoggerPreConfigureEvent, (event) => {
          order.push(
            `pre (configured: ${serviceContainer.getInstanceOf(LoggerFactory).isConfigured()})`,
          );
          expect(event.getConfig()).toBe(serviceContainer.getParameter(config));
          event.setConfig(changed);
        });
        eventManager.on(LoggerPostConfigureEvent, (event) => {
          order.push(
            `post (configured: ${serviceContainer.getInstanceOf(LoggerFactory).isConfigured()})`,
          );
          expect(event.getConfig()).toBe(changed);
        });

        module.handlePreInit(createEvent(PreInitEvent));
        await module.handlePostInit(createEvent(PostInitEvent));

        expect(order).toEqual(['pre (configured: false)', 'post (configured: true)']);
        // The level the listener set is the one that applies
        serviceContainer.getInstanceOf(LoggerFactory).getLogger('app').debug('Under the level');
        expect(written()).toEqual(['info lifecycle Script starting']);
      });
    });

    describe('when the process ends before the configuration is loaded', () => {
      it('should write the warnings and errors that were kept, once for the whole process', async () => {
        let stderr = '';
        const writeSync = vi.spyOn(fs, 'writeSync').mockImplementation((fd: number, data: any) => {
          stderr += fd === 2 ? data : '';
          return Buffer.byteLength(data);
        });
        const configured = new LoggerModule();
        const configuredContainer = serviceContainer;
        const loggers = new LoggerFactory();
        serviceContainer = new ServiceContainer();
        serviceContainer.addService('logger_factory', loggers);

        // Two modules in the same process, as when an installation starts other scripts
        configured.handlePreInit(
          createEvent(PreInitEvent, configuredContainer, INITIALIZATION_CONTEXT.INSTALL),
        );
        await configured.handlePostInit(
          createEvent(PostInitEvent, configuredContainer, INITIALIZATION_CONTEXT.INSTALL),
        );
        module.handlePreInit(createEvent(PreInitEvent));
        loggers.getLogger('app').warn('Kept warning', { reason: 'early' });
        loggers.getLogger('app').debug('Kept detail');
        const recordsBefore = [...records];

        expect(exitListeners).toHaveLength(1);
        exitListeners[0]();
        writeSync.mockRestore();

        expect(
          stderr
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line)),
        ).toEqual([
          {
            level: 'warn',
            time: expect.any(String),
            scope: 'app',
            reason: 'early',
            message: 'Kept warning',
          },
        ]);
        expect(loggers.isConfigured()).toBe(true);
        // The module that was configured is left as it is
        expect(records).toEqual(recordsBefore);
      });
    });
  });
});
