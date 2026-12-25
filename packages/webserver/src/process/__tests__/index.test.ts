// eslint-disable-next-line max-classes-per-file
import * as http from 'http';
import * as https from 'https';
import { AddressInfo } from 'net';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

import { Arguments, CommandBuilder } from '@alliage/framework';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import {
  AdapterServerInitializedEvent,
  AdapterServerStartedEvent,
  AdapterServerStoppedEvent,
} from '@alliage/webserver';

import { WebProcess } from '../index.js';
import {
  AbstractAdapter,
  REQUEST_PHASE,
  RequestListenerParameters,
} from '../../adapter/index.js';
import { AbstractController } from '../../controller/index.js';
import { HTTP_METHOD } from '../../network/index.js';
import { AbstractMiddleware } from '../../middleware/index.js';
import { createExchange } from '../../network/__tests__/fixtures.js';

import { certificate, privateKey } from './certificate.js';

class DummyAdapter extends AbstractAdapter {
  getName = () => 'dummy_adapter';

  // The adapter answers every request by itself
  createRequestListener = vi.fn(
    (_parameters: RequestListenerParameters): http.RequestListener =>
      (_req, res) =>
        res.end('answered by the adapter'),
  );
}

class DummyController1 extends AbstractController {
  constructor() {
    super();
    this.addRoute(HTTP_METHOD.GET, '/one', () => undefined);
  }
}
class DummyController2 extends AbstractController {
  constructor() {
    super();
    this.addRoute(HTTP_METHOD.POST, '/two', () => undefined);
  }
}

// The last two arguments of a process whose logs are not looked at
function silentLoggers() {
  const loggers = new LoggerFactory();
  return [loggers.getLogger('webserver'), loggers] as const;
}

// The names of the middlewares, in the order they were applied
let applied: string[] = [];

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
      applied.push(name);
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

    // What the server was like when each event was emitted
    let listeningWhenInitialized: boolean;
    let listeningWhenStarted: boolean;
    let server: http.Server;
    const adapterServerInitializedEventHandler = vi.fn((event: AdapterServerInitializedEvent) => {
      server = event.getServer();
      listeningWhenInitialized = server.listening;
    });
    const adapterServerStartedEventHandler = vi.fn(() => {
      listeningWhenStarted = server.listening;
    });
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
      loggers,
    );

    const getUrl = (path = '/') => `http://localhost:${(server.address() as AddressInfo).port}${path}`;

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
      let execution: Promise<boolean>;
      beforeAll(async () => {
        // The port is chosen by the system
        execution = webProcess.execute(Arguments.create({ port: 0 }));
        await vi.waitFor(() => expect(adapterServerStartedEventHandler).toHaveBeenCalled());
      });

      it('should ask the adapter for a request listener, with the routes of the controllers and a fallback', () => {
        expect(adapter.createRequestListener).toHaveBeenCalledWith({
          routes: [
            { method: 'GET', path: '/one', handle: expect.any(Function) },
            { method: 'POST', path: '/two', handle: expect.any(Function) },
          ],
          fallback: expect.any(Function),
        });
      });

      it('should apply the middlewares in the order they ask for', async () => {
        const { fallback } = adapter.createRequestListener.mock.calls[0][0];
        const { request, response } = createExchange();
        applied = [];

        await fallback(request, response);

        expect(applied).toEqual([
          'Middleware1',
          'Middleware2',
          'Middleware3',
          'Middleware4',
          'Middleware5',
          'Middleware6',
        ]);
      });

      it('should have triggered the ADAPTER_EVENT.SERVER_INITIALIZED event before the server listens', () => {
        expect(adapterServerInitializedEventHandler).toHaveBeenCalled();

        const event: AdapterServerInitializedEvent =
          adapterServerInitializedEventHandler.mock.calls[0][0];

        expect(event.getType()).toEqual('@webserver/ADAPTER_EVENTS/SERVER_INITIALIZED');
        expect(event.getAdapter()).toEqual('dummy_adapter');
        expect(event.getOptions()).toEqual({
          port: 0,
          host: 'localhost',
        });
        expect(event.getServer()).toBeInstanceOf(http.Server);
        expect(event.getServer()).not.toBeInstanceOf(https.Server);
        expect(listeningWhenInitialized).toBe(false);
      });

      it('should start a server that gives the requests to the listener of the adapter', async () => {
        const res = await fetch(getUrl());

        expect(await res.text()).toEqual('answered by the adapter');
      });

      it('should have triggered the ADAPTER_EVENT.SERVER_STARTED event once the server listens', () => {
        expect(adapterServerStartedEventHandler).toHaveBeenCalled();

        const event: AdapterServerStartedEvent = adapterServerStartedEventHandler.mock.calls[0][0];

        expect(event.getType()).toEqual('@webserver/ADAPTER_EVENTS/SERVER_STARTED');
        expect(event.getAdapter()).toEqual('dummy_adapter');
        expect(event.getOptions()).toEqual({
          port: 0,
          host: 'localhost',
        });
        expect(listeningWhenStarted).toBe(true);
      });

      it('should tell the routes, the order of the middlewares and that the server is started', () => {
        expect(log.mock.calls).toEqual([
          [
            'debug',
            'webserver',
            'Route mapped',
            undefined,
            { method: 'GET', path: '/one', controller: 'DummyController1' },
          ],
          [
            'debug',
            'webserver',
            'Route mapped',
            undefined,
            { method: 'POST', path: '/two', controller: 'DummyController2' },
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
            { adapter: 'dummy_adapter', port: 0, host: 'localhost', secured: false },
          ],
        ]);
      });

      it('should log an error of the server once it is started', () => {
        const error = new Error('EMFILE');
        log.mockClear();

        server.emit('error', error);

        expect(log.mock.calls).toEqual([
          ['error', 'webserver', 'Server error', undefined, { error }],
        ]);
      });

      it('should display a message containing the port when the server is started', () => {
        expect(processWriteSpy).toHaveBeenCalledWith('Webserver started - Listening on: 0\n');
      });

      it('should run until it is shut down', async () => {
        webProcess.shutdown(true);

        expect(await execution).toBe(true);
      });

      it('should fail when the server cannot listen', async () => {
        const { port } = server.address() as AddressInfo;
        const failingProcess = new WebProcess(
          { port, host: 'localhost' },
          new DummyAdapter(),
          [],
          [],
          new EventManager(),
          ...silentLoggers(),
        );

        await expect(failingProcess.execute(Arguments.create({ port }))).rejects.toThrow(
          'EADDRINUSE',
        );
      });
    });

    describe('secured server', () => {
      it('should serve HTTPS with the certificate and the private key of the configuration', async () => {
        const secureEventManager = new EventManager();
        let secureServer!: https.Server;
        secureEventManager.on(AdapterServerInitializedEvent, (event) => {
          secureServer = event.getServer() as https.Server;
        });
        const secureProcess = new WebProcess(
          { port: 0, host: 'localhost', isSecured: true, certificate, privateKey },
          // The listener may be asynchronous to build
          Object.assign(new DummyAdapter(), {
            createRequestListener: async () => (_req: unknown, res: http.ServerResponse) =>
              res.end('answered over HTTPS'),
          }),
          [],
          [],
          secureEventManager,
          ...silentLoggers(),
        );
        secureProcess.execute(Arguments.create({ port: 0 }));
        await vi.waitFor(() => expect(secureServer?.listening).toBe(true));

        const body = await new Promise((resolve, reject) => {
          https
            .get(
              { port: (secureServer.address() as AddressInfo).port, rejectUnauthorized: false },
              (res) => res.on('data', (data) => resolve(data.toString())),
            )
            .on('error', reject);
        });

        expect(secureServer).toBeInstanceOf(https.Server);
        expect(body).toEqual('answered over HTTPS');
        await secureProcess.terminate();
      });
    });

    describe('order of the middlewares', () => {
      const processes: WebProcess[] = [];

      async function getOrder(middlewares: AbstractMiddleware[]) {
        const orderAdapter = new DummyAdapter();
        const orderEventManager = new EventManager();
        const started = vi.fn();
        orderEventManager.on(AdapterServerStartedEvent, started);
        const orderedProcess = new WebProcess(
          { port: 0 },
          orderAdapter,
          middlewares,
          [],
          orderEventManager,
          ...silentLoggers(),
        );
        processes.push(orderedProcess);
        const execution = orderedProcess.execute(Arguments.create({ port: 0 }));
        await Promise.race([execution, vi.waitFor(() => expect(started).toHaveBeenCalled())]);

        const { request, response } = createExchange();
        applied = [];
        await orderAdapter.createRequestListener.mock.calls[0][0].fallback(request, response);
        return applied;
      }

      afterAll(() => Promise.all(processes.map((orderedProcess) => orderedProcess.terminate())));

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
      it('should stop the server', async () => {
        const url = getUrl();

        log.mockClear();

        await webProcess.terminate();

        expect(server.listening).toBe(false);
        await expect(fetch(url)).rejects.toThrow();
      });

      it('should have triggered the ADAPTER_EVENT.SERVER_STOPPED event', () => {
        expect(adapterServerStoppedEventHandler).toHaveBeenCalled();

        const event: AdapterServerStoppedEvent = adapterServerStoppedEventHandler.mock.calls[0][0];

        expect(event.getType()).toEqual('@webserver/ADAPTER_EVENTS/SERVER_STOPPED');
        expect(event.getAdapter()).toEqual('dummy_adapter');
      });

      it('should tell that the server is stopped', () => {
        expect(log.mock.calls).toEqual([
          ['info', 'webserver', 'Server stopped', undefined, { adapter: 'dummy_adapter' }],
        ]);
      });

      it('should do nothing but trigger the event when the server has not been started', async () => {
        const stopped = vi.fn();
        const notStartedEventManager = new EventManager();
        notStartedEventManager.on(AdapterServerStoppedEvent, stopped);
        const notStartedProcess = new WebProcess(
          { port: 0 },
          new DummyAdapter(),
          [],
          [],
          notStartedEventManager,
          ...silentLoggers(),
        );

        await notStartedProcess.terminate();

        expect(stopped).toHaveBeenCalledTimes(1);
      });
    });
  });
});
