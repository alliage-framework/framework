// eslint-disable-next-line max-classes-per-file
import * as http from 'http';
import { describe, it, expect, beforeAll, vi } from 'vitest';

import { Arguments, CommandBuilder } from '@alliage/framework';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import {
  AdapterServerInitializedEvent,
  AdapterServerStartedEvent,
  AdapterServerStoppedEvent,
} from '@alliage/webserver';

import { WebProcess } from '../index.js';
import { AbstractAdapter, REQUEST_PHASE } from '../../adapter/index.js';
import { AbstractController } from '../../controller/index.js';
import { AbstractMiddleware } from '../../middleware/index.js';

class DummyAdapter extends AbstractAdapter {
  getName = () => 'dummy_adapter';

  initialize = vi.fn().mockReturnThis();

  setMiddlewares = vi.fn().mockReturnThis();

  setControllers = vi.fn().mockReturnThis();

  getNativeServer = vi.fn().mockReturnValue(http.createServer());

  start = vi.fn().mockResolvedValue(undefined);

  stop = vi.fn().mockResolvedValue(undefined);
}

class DummyController1 extends AbstractController {
  getRoutes() {
    return [
      ['GET', '/dummy', () => undefined],
      ['POST', '/dummy/:id', () => undefined],
    ] as ReturnType<AbstractController['getRoutes']>;
  }
}
class DummyController2 extends AbstractController {}

function createMiddleware(
  name: string,
  after: () => (typeof AbstractMiddleware)[] = () => [],
  before: () => (typeof AbstractMiddleware)[] = () => [],
) {
  class Middleware extends AbstractMiddleware {
    public name = name;

    getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

    applyBefore = () => before();

    applyAfter = () => after();

    apply() {
      // empty
    }
  }

  return Middleware;
}

let Middleware2: any;
let Middleware3: any;
let Middleware4: any;
let Middleware5: any;
let Middleware6: any;

const Middleware1 = createMiddleware(
  'Middleware1',
  () => [],
  () => [Middleware2!],
);
Middleware2 = createMiddleware(
  'Middleware2',
  () => [],
  () => [Middleware3!],
);
Middleware3 = createMiddleware(
  'Middleware3',
  () => [Middleware1!],
  () => [Middleware4!],
);
Middleware4 = createMiddleware(
  'Middleware4',
  () => [],
  () => [Middleware5!, Middleware6!],
);
Middleware5 = createMiddleware('Middleware5', () => [Middleware1, Middleware3!]);
Middleware6 = createMiddleware('Middleware6', () => [Middleware1, Middleware3!]);

describe('webserver/process', () => {
  describe('WebProcess', () => {
    const middleware1 = new Middleware1();
    const middleware2 = new Middleware2();
    const middleware3 = new Middleware3();
    const middleware4 = new Middleware4();
    const middleware5 = new Middleware5();
    const middleware6 = new Middleware6();

    const controller1 = new DummyController1();
    const controller2 = new DummyController2();

    const adapter = new DummyAdapter();

    const eventManager = new EventManager();
    const loggers = new LoggerFactory();
    const log = vi.spyOn(loggers, 'log');

    const processWriteSpy = vi.spyOn(process.stdout, 'write');

    const adapterServerInitializedEventHandler = vi.fn();
    const adapterServerStartedEventHandler = vi.fn();
    const adapterServerStoppedEventHandler = vi.fn();

    eventManager.on(AdapterServerInitializedEvent, adapterServerInitializedEventHandler);
    eventManager.on(AdapterServerStartedEvent, adapterServerStartedEventHandler);
    eventManager.on(AdapterServerStoppedEvent, adapterServerStoppedEventHandler);

    const webProcess = new WebProcess(
      {
        port: 4242,
        host: 'localhost',
      },
      adapter,
      [middleware3, middleware2, middleware4, middleware1, middleware5, middleware6],
      [controller1, controller2],
      eventManager,
      loggers.getLogger('webserver'),
    );

    describe('#getName', () => {
      it('should return the process name', () => {
        expect(webProcess.getName()).toEqual('web');
      });
    });

    describe('#configure', () => {
      it('should expect the port argument', () => {
        const commandBuilder = CommandBuilder.create();
        webProcess.configure(commandBuilder);

        expect(commandBuilder.getArguments()).toEqual([
          { name: 'port', type: 'number', describe: "Server's port", default: 4242 },
        ]);
      });
    });

    describe('#execute', () => {
      beforeAll(async () => {
        const args = Arguments.create({ port: 4242 });
        setTimeout(() => webProcess.shutdown(true), 1);
        await webProcess.execute(args);
      });

      it('should initialize the adapter by providing the controllers, middlewares and server options', () => {
        expect(adapter.initialize).toHaveBeenCalledWith({
          middlewares: [
            middleware1,
            middleware2,
            middleware3,
            middleware4,
            middleware5,
            middleware6,
          ],
          controllers: [controller1, controller2],
          options: {
            port: 4242,
            host: 'localhost',
          },
        });
      });

      it('should have triggered the ADAPTER_EVENT.SERVER_INITIALIZED event', () => {
        expect(adapterServerInitializedEventHandler).toHaveBeenCalled();

        const event: AdapterServerInitializedEvent =
          adapterServerInitializedEventHandler.mock.calls[0][0];

        expect(event.getType()).toEqual('@webserver/ADAPTER_EVENTS/SERVER_INITIALIZED');
        expect(event.getAdapter()).toEqual('dummy_adapter');
        expect(event.getOptions()).toEqual({
          port: 4242,
          host: 'localhost',
        });
        expect(event.getServer()).toBe(adapter.getNativeServer());
      });

      it('should start the adapter', () => {
        expect(adapter.start).toHaveBeenCalledWith({
          port: 4242,
          host: 'localhost',
        });
      });

      it('should have triggered the ADAPTER_EVENT.SERVER_STARTED event', () => {
        expect(adapterServerStartedEventHandler).toHaveBeenCalled();

        const event: AdapterServerStartedEvent = adapterServerStartedEventHandler.mock.calls[0][0];

        expect(event.getType()).toEqual('@webserver/ADAPTER_EVENTS/SERVER_STARTED');
        expect(event.getAdapter()).toEqual('dummy_adapter');
        expect(event.getOptions()).toEqual({
          port: 4242,
          host: 'localhost',
        });
      });

      it('should display a message containing the port when the server is started', () => {
        expect(processWriteSpy).toHaveBeenCalledWith('Webserver started - Listening on: 4242\n');
      });

      it('should tell the routes, the order of the middlewares and that the server is started', () => {
        expect(log.mock.calls).toEqual([
          [
            'debug',
            'webserver',
            'Route mapped',
            undefined,
            { method: 'GET', path: '/dummy', controller: 'DummyController1' },
          ],
          [
            'debug',
            'webserver',
            'Route mapped',
            undefined,
            { method: 'POST', path: '/dummy/:id', controller: 'DummyController1' },
          ],
          [
            'debug',
            'webserver',
            'Middlewares ordered',
            undefined,
            { middlewares: Array(6).fill('Middleware') },
          ],
          [
            'info',
            'webserver',
            'Server started',
            undefined,
            { adapter: 'dummy_adapter', port: 4242, host: 'localhost', secured: false },
          ],
        ]);
      });
    });

    describe('order of the middlewares', () => {
      async function getOrder(middlewares: AbstractMiddleware[]) {
        const orderAdapter = new DummyAdapter();
        const orderedProcess = new WebProcess(
          { port: 4242 },
          orderAdapter,
          middlewares,
          [],
          new EventManager(),
          new LoggerFactory().getLogger('webserver'),
        );
        setTimeout(() => orderedProcess.shutdown(true), 1);
        await orderedProcess.execute(Arguments.create({ port: 4242 }));
        return orderAdapter.initialize.mock.calls[0][0].middlewares.map(
          (middleware: { name: string }) => middleware.name,
        );
      }

      it('should honour a constraint between two middlewares separated by unrelated ones', async () => {
        const Logger = createMiddleware('Logger');
        const RateLimit = createMiddleware('RateLimit');
        const Auth = createMiddleware(
          'Auth',
          () => [],
          () => [Logger],
        );

        expect(await getOrder([new Logger(), new RateLimit(), new Auth()])).toEqual([
          'Auth',
          'Logger',
          'RateLimit',
        ]);
      });

      it('should keep the registration order of the middlewares without constraint', async () => {
        const A = createMiddleware('A');
        const B = createMiddleware('B');
        const C = createMiddleware('C');

        expect(await getOrder([new B(), new C(), new A()])).toEqual(['B', 'C', 'A']);
      });

      it('should fail when the constraints are circular', async () => {
        let B: typeof AbstractMiddleware;
        const A = createMiddleware('A', () => [B]);
        B = createMiddleware('B', () => [A]);

        await expect(getOrder([new A(), new (B as any)()])).rejects.toThrow(
          'Circular order between middlewares on "Middleware"',
        );
      });
    });

    describe('#terminate', () => {
      it('should stop the adapter', async () => {
        log.mockClear();
        await webProcess.terminate();
        expect(adapter.stop).toHaveBeenCalled();
        expect(log.mock.calls).toEqual([
          ['info', 'webserver', 'Server stopped', undefined, { adapter: 'dummy_adapter' }],
        ]);
      });

      it('should have triggered the ADAPTER_EVENT.SERVER_STOPPED event', () => {
        expect(adapterServerStoppedEventHandler).toHaveBeenCalled();

        const event: AdapterServerStoppedEvent = adapterServerStoppedEventHandler.mock.calls[0][0];

        expect(event.getType()).toEqual('@webserver/ADAPTER_EVENTS/SERVER_STOPPED');
        expect(event.getAdapter()).toEqual('dummy_adapter');
      });
    });
  });
});
