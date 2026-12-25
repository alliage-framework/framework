/* eslint-disable max-classes-per-file */
import * as http from 'http';
import * as https from 'https';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

import getPort from 'get-port';
import * as bodyParser from 'body-parser';
import axios, { AxiosError } from 'axios';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory, LogRecord } from '@alliage/logger';

const EXPRESS_VERSION = require('express/package.json').version;

import {
  AbstractController,
  Delete,
  Get,
  Post,
  Put,
  Context,
  AdapterNotFoundEvent,
  AdapterPostControllerEvent,
  AdapterPostRequestEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  AbstractMiddleware,
  REQUEST_PHASE,
  ServerOptions,
  AbstractRequest,
  AbstractResponse,
} from '@alliage/webserver';

import { ADAPTER_NAME, ExpressAdapter } from '../index.js';
import { Request } from '../../network/request.js';
import { Response } from '../../network/response.js';
import { createNativeMiddleware } from '../../middleware/native-middleware.js';

class Controller1 extends AbstractController {
  @Get('/controller1/get/:param')
  getAction(req: Request, res: Response, _adapter: string, extraArg: string) {
    res.setBody({
      param: req.getParams().param,
      extraArg,
    });
    return 'dummy-return-value';
  }

  @Post('/controller1/post')
  postAction(req: Request<{ param: string }>, res: Response) {
    res.setBody({
      param: req.getBody().param,
    });
  }
}

class Controller2 extends AbstractController {
  @Delete('/controller2/delete/:id')
  deleteAction(req: Request) {
    throw new Error(`error with id: ${req.getParams().id}`);
  }

  @Put('/controller2/put')
  putAction(_req: Request, res: Response) {
    res.setBody({ message: 'Request ended by controller' }).end();
  }
}

const BodyParserMiddleware = createNativeMiddleware(bodyParser.json, {
  args: () => [{ strict: true }],
});

class RequestEndingMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  apply(context: Context) {
    const { endRequest } = context.getRequest().getQuery();
    if (endRequest) {
      context.getResponse().setBody({ message: 'Request ended by middleware' }).end();
    }
  }
}

class ErrorTriggeringMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  apply(context: Context) {
    const { error } = context.getRequest().getQuery();
    if (error) {
      throw new Error(error as string);
    }
  }
}

class ResponseTransformerMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.POST_CONTROLLER;

  apply(context: Context) {
    const res = context.getResponse() as Response<Record<string, unknown>>;
    res.setBody({
      ...res.getBody(),
      transformed: true,
    });
  }
}

class ErrorHandlerMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.POST_CONTROLLER;

  apply(context: Context, error: Error) {
    context.getResponse().setStatus(500).setBody({
      message: error.message,
      adapter: context.getAdapter(),
    });
  }
}

describe('webserver/adapter', () => {
  describe('ExpressAdapter', () => {
    const eventManager = new EventManager();

    const preRequestEventHandler = vi.fn();
    const postRequestEventHandler = vi.fn();
    const notFoundEventHandler = vi.fn();
    const preControllerEventHandler = vi.fn();
    const postControllerEventHandler = vi.fn();

    eventManager.on(AdapterPreControllerEvent, preRequestEventHandler);
    eventManager.on(AdapterPostControllerEvent, postRequestEventHandler);
    eventManager.on(AdapterNotFoundEvent, notFoundEventHandler);
    eventManager.on(AdapterPreControllerEvent, preControllerEventHandler);
    eventManager.on(AdapterPostControllerEvent, postControllerEventHandler);

    // Everything the adapter and the services it calls log, as it reaches a transport
    const records: LogRecord[] = [];
    const loggers = new LoggerFactory();
    loggers.configure(
      {
        level: 'trace',
        scopes: {},
        fields: {},
        redact: [],
        transports: [{ type: 'memory' }],
      },
      [
        {
          getName: () => 'memory',
          getParamsSchema: () => ({ safeParse: () => ({ success: true, data: {} }) }) as any,
          createWriter: () => ({ write: (record: LogRecord) => void records.push(record) }),
        },
      ],
      [],
    );
    const logged = () =>
      records.map(({ level, scope, message, fields }) => ({ level, scope, message, ...fields }));

    function createAdapter(options: ServerOptions, initialize = true) {
      const a = new ExpressAdapter(
        {
          settings: {
            'x-powered-by': false,
          },
        },
        eventManager,
        loggers,
      );

      if (initialize) {
        a.initialize({
          controllers: [new Controller1(), new Controller2()],
          middlewares: [
            new RequestEndingMiddleware(),
            new ErrorTriggeringMiddleware(),
            new BodyParserMiddleware(),
            new ResponseTransformerMiddleware(),
            new ErrorHandlerMiddleware(),
          ],
          options,
        });
      }

      return a;
    }

    let port: number;
    let adapter: ExpressAdapter;
    beforeAll(async () => {
      port = await getPort();
      adapter = createAdapter({ port });
    });

    beforeEach(() => {
      vi.resetAllMocks();
      records.length = 0;
    });

    describe('unsecured server', () => {
      describe('#start', () => {
        it('should start a webserver with the given middlewares and controllers', async () => {
          await adapter.start({ port });

          // Test parameter in the path + middleware that transforms the body
          preRequestEventHandler.mockImplementationOnce((event: AdapterPreRequestEvent) => {
            expect(event.getRequest()).toBeInstanceOf(AbstractRequest);
            expect(event.getResponse()).toBeInstanceOf(AbstractResponse);
            expect(event.getAdapter()).toEqual(ADAPTER_NAME);
          });

          preControllerEventHandler.mockImplementationOnce((event: AdapterPreControllerEvent) => {
            expect(event.getController()).toBeInstanceOf(Controller1);
            expect(event.getHandler()).toBe(Controller1.prototype.getAction);
            expect(event.getRequest()).toBeInstanceOf(AbstractRequest);
            expect(event.getResponse()).toBeInstanceOf(AbstractResponse);
            expect(event.getArguments()).toEqual([
              event.getRequest(),
              event.getResponse(),
              event.getAdapter(),
            ]);
            expect(event.getAdapter()).toEqual(ADAPTER_NAME);

            event.setArguments([...event.getArguments(), 'dummy-extra-arg']);
          });

          postControllerEventHandler.mockImplementationOnce((event: AdapterPostControllerEvent) => {
            expect(event.getController()).toBeInstanceOf(Controller1);
            expect(event.getHandler()).toBe(Controller1.prototype.getAction);
            expect(event.getRequest()).toBeInstanceOf(AbstractRequest);
            expect(event.getResponse()).toBeInstanceOf(AbstractResponse);
            expect(event.getReturnedValue()).toEqual('dummy-return-value');
            expect(event.getAdapter()).toEqual(ADAPTER_NAME);
          });

          postRequestEventHandler.mockImplementationOnce((event: AdapterPostRequestEvent) => {
            expect(event.getRequest()).toBeInstanceOf(AbstractRequest);
            expect(event.getResponse()).toBeInstanceOf(AbstractResponse);
            expect(event.getAdapter()).toEqual(ADAPTER_NAME);
          });

          const res1 = await axios.get(`http://localhost:${port}/controller1/get/test1`);
          expect(res1.data).toEqual({
            param: 'test1',
            extraArg: 'dummy-extra-arg',
            transformed: true,
          });
          expect(res1.headers['x-powered-by']).toBeUndefined();
          expect(preRequestEventHandler).toHaveBeenCalledTimes(1);
          expect(postRequestEventHandler).toHaveBeenCalledTimes(1);
          expect(preControllerEventHandler).toHaveBeenCalledTimes(1);
          expect(postControllerEventHandler).toHaveBeenCalledTimes(1);

          // Test request body
          const res2 = await axios.post(`http://localhost:${port}/controller1/post`, {
            param: 'test2',
          });
          expect(res2.data).toEqual({
            param: 'test2',
            transformed: true,
          });

          // Test error catching middleware
          let error1: AxiosError;
          try {
            await axios.delete(`http://localhost:${port}/controller2/delete/4242`);
          } catch (e) {
            error1 = e as AxiosError;
          }

          expect(error1!).toBeInstanceOf(Error);
          expect(error1!.response?.status).toEqual(500);
          expect(error1!.response?.data).toEqual({
            message: 'error with id: 4242',
            adapter: `express-${EXPRESS_VERSION}`,
          });

          // Test that middleware are not called when controller has ended the request
          const res3 = await axios.put(`http://localhost:${port}/controller2/put`);
          expect(res3.data).toEqual({ message: 'Request ended by controller' });

          // Test thar errors in the middlewares are also caught
          let error2: AxiosError;
          try {
            await axios.get(
              `http://localhost:${port}/controller1/get/test1?error=middleware_error`,
            );
          } catch (e) {
            error2 = e as AxiosError;
          }
          expect(error2!).toBeInstanceOf(Error);
          expect(error2!.response?.status).toEqual(500);
          expect(error2!.response?.data).toEqual({
            message: 'middleware_error',
            adapter: `express-${EXPRESS_VERSION}`,
          });

          // Test that controllers are not called when the request has ended in a middleware
          const res4 = await axios.get(
            `http://localhost:${port}/controller1/get/test1?endRequest=1`,
          );
          expect(res4.data).toEqual({
            message: 'Request ended by middleware',
          });

          // Test 404 error
          notFoundEventHandler.mockImplementationOnce((event: AdapterNotFoundEvent) => {
            expect(event.getRequest()).toBeInstanceOf(AbstractRequest);
            expect(event.getResponse()).toBeInstanceOf(AbstractResponse);
            expect(event.getAdapter()).toEqual(ADAPTER_NAME);
          });

          let error3: AxiosError;
          try {
            await axios.get(`http://localhost:${port}/non-existing-path`);
          } catch (e) {
            error3 = e as AxiosError;
          }

          expect(notFoundEventHandler).toHaveBeenCalledTimes(1);
          expect(error3!).toBeInstanceOf(Error);
          expect(error3!.response?.status).toEqual(404);
          expect(error3!.response?.data).toEqual('Not found');
        });

        it('should throw an error if something wrong happens when starting the server', async () => {
          const errorAtStartAdapter = createAdapter({ port });

          const server = errorAtStartAdapter.getNativeServer();
          vi.spyOn(server, 'listen').mockImplementation(() => server);

          setTimeout(() => server.emit('error', new Error('START_ERROR')), 0);
          let error: Error | undefined;
          try {
            await errorAtStartAdapter.start({ port });
          } catch (e) {
            error = e as Error;
          }

          expect(error).toBeInstanceOf(Error);
          expect(error?.message).toEqual('START_ERROR');
        });
      });

      describe('#stop', () => {
        it('should stop the server', async () => {
          await adapter.stop();

          let error: AxiosError;
          try {
            await axios.get(`http://localhost:${port}/controller1/get/test1`);
          } catch (e) {
            error = e as AxiosError;
          }

          expect(error!).toBeDefined();
          expect(['ECONNREFUSED', 'ECONNRESET']).toContain(error!.code);
        });

        it('should throw an error if an error happens while stopping the server', async () => {
          await adapter.start({ port });
          const server: http.Server = adapter.getNativeServer();

          const error = new Error('close error');
          vi.spyOn(server, 'close').mockImplementation((callback: any) => callback(error));

          let thrownError: Error;
          try {
            await adapter.stop();
          } catch (e) {
            thrownError = e as Error;
          }

          expect(thrownError!).toBeInstanceOf(Error);
          expect(thrownError!.message).toEqual('close error');
          vi.restoreAllMocks();
          server.close();
        });

        it('should do nothing and not fail if the server has not been started', async () => {
          let error: Error;
          const newAdapter = new ExpressAdapter(
            {
              settings: {
                'x-powered-by': false,
              },
            },
            eventManager,
            loggers,
          );
          try {
            await newAdapter.stop();
          } catch (e) {
            error = e as Error;
          }

          expect(error!).toBeUndefined();
        });
      });
    });

    describe('secured server', () => {
      const certificate = `-----BEGIN CERTIFICATE-----
MIIDFjCCAf4CCQDYUuUSZJem/jANBgkqhkiG9w0BAQsFADBNMQswCQYDVQQGEwJG
UjEOMAwGA1UECAwFUGFyaXMxDjAMBgNVBAcMBVBhcmlzMQ4wDAYDVQQKDAVCb3Jp
czEOMAwGA1UECwwFQm9yaXMwHhcNMjAxMDMxMTQzMjUxWhcNMjExMDMxMTQzMjUx
WjBNMQswCQYDVQQGEwJGUjEOMAwGA1UECAwFUGFyaXMxDjAMBgNVBAcMBVBhcmlz
MQ4wDAYDVQQKDAVCb3JpczEOMAwGA1UECwwFQm9yaXMwggEiMA0GCSqGSIb3DQEB
AQUAA4IBDwAwggEKAoIBAQDMqoHR7BhpfkMS1PM1HAMU0poZGKydfQFQxR1m1I/8
FTPu/Sg6BRDuOWg/HkAfk/a4uDGQy6sotrcSWpO9kCMLmEOx92aGSwIqVMJayHpg
KPB4/pmZ5qPyxfc3EzVDVsItDY5qxfZMNgOtpL03B6CcK93kNkIL16QBNaAollZt
YQc0qxin9fvmSRle12wICKhcFNZoAYOM3zjQ7moqaJFFKiYGyq7UcDyLL8sSo+bn
5BAgxyDYXt97NIrzhyHvSeLOs0MHYQUD/kZx5rRDapzdJoAFWkUoc7kFKCjXx9K+
YY98Ydm2RB/RuvImhQVc7SpXemPfUSAu1b3Cn6q5RLyPAgMBAAEwDQYJKoZIhvcN
AQELBQADggEBAHvoWlCG9CAq+cyFtBi5r8PJUGfprspd2I6KcobnZ8fFiJiGmrR9
bmAgbaqglIn6AuwckCvs7yYTwAX5fkv662TQOPWBmkRcqZnAoY5EOGQAF5XnKHha
hSnkyeQescuiMVZ4VBLEeIFkOUrUZ8e3ia//w3cYacuRSzmeng+oIntEqu8rFquU
1l5oV3mUK6U/s4IQtvIaXiEE2LvlOLFzYCdwQqLypRFUnZLaFlGxWyynb0yRTCeD
AXtcpgt2K0jQKuLEBOBf2McXJRZXqsYLL7J09PQdTnbErZ1lrgsGNWX+cGfPUj18
60ZH+b/zfHVk48rIhFkKewmJqe3uWoKLeBk=
-----END CERTIFICATE-----`;

      const privateKey = `-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQDMqoHR7BhpfkMS
1PM1HAMU0poZGKydfQFQxR1m1I/8FTPu/Sg6BRDuOWg/HkAfk/a4uDGQy6sotrcS
WpO9kCMLmEOx92aGSwIqVMJayHpgKPB4/pmZ5qPyxfc3EzVDVsItDY5qxfZMNgOt
pL03B6CcK93kNkIL16QBNaAollZtYQc0qxin9fvmSRle12wICKhcFNZoAYOM3zjQ
7moqaJFFKiYGyq7UcDyLL8sSo+bn5BAgxyDYXt97NIrzhyHvSeLOs0MHYQUD/kZx
5rRDapzdJoAFWkUoc7kFKCjXx9K+YY98Ydm2RB/RuvImhQVc7SpXemPfUSAu1b3C
n6q5RLyPAgMBAAECggEAXEaT+X2lFAslWpxAezWB/iVl7OK/ENKHgU8eDnrP4Cv/
GkVxmZcnJwEjCzIsXxBrMKV7U3lAVj7rE49bBSCzbEreWqLcyreO5l8Isb2pzykm
IqdHwafHS3IOH/q9DPtU2NM/3swaXAoOZn/b/6+krkTo6je8V3KGMzVmXGZL2UwT
c9abN/9kkHCFczMXeC3z2U7E4BHWXAV9LnQH5OGg3jD++GkulfHXpX7V6Ze1vQUX
cBR8uVpEgnDkfUQmm77TOj0WoXyS90ku1lDZVBhF+Xb2ePhykD4ZEPhgZSwsWein
d8YRXagNA1Q4Q6wXksiz0Fj2blvGNUihadOtZ/0AYQKBgQDnu/WMtMRwY++iP1AR
sRAzwYpcbXrVvfMbkC0jx2mlqCjA28Jf/rVUnVV+VTXtvvYeZ2xzDyw4cUO4j07G
00iwwlN3ls6+EhQmGJ2WqTBQypRwlEXlX4GTFyd0ZRFpCqkTGKNfhVK9RpLHwSGF
aKY6CQzDptQc5amftbpVIcBhIwKBgQDiGPAxIUwe712/CSL3rpE3cXOVv2o9iwiX
NMDxVZIoBPSqo9/xaUoWr2HOzFofGe8Mm0YfBipja3vVj6NNxJdU+MqGqTSQls3U
P+unJFDf5dJ8Qq9tQovVd77qvWPij/KOeeAnDhoU/XCiPFGfxxV/WuXAmEHIHqj+
CsW8NanrpQKBgCghF3ufTik8VSIenqoBpJGh4WjyGIRtGW1bgUWh4byrKyuCot1m
yVX2zPhMn0Mlf49yT4h5RyobCyQpxPWPXxYlALlD51do4A5c0uVlNRW4jw4TzyrS
aCjlqJJychpjmzXQXXJMLzDRyNdIrZphre9847X57N94MfCTUsotRxhLAoGBAIul
V4UgycE5mq9JV12fZnXWDsvo5BeK7g1mOd1VOuaY2P0kJkcW/vmv7TsrIGahP/KL
XO4AguHRGzU2eGiqCcYjvAMcMyky24JC0Kv1VDZV3oF9NpjHR1LbmQGnZDAlNG0n
fXjhzt40AwNROiDzd6WnYMxpvgd6WGpAAQ1UH9U5AoGAdbBmZwhFI6mBomwOQ1ZR
d6QDcbKhIpnDMhc8gU4KM+o2+gvKFSvBfcHXDn5shJn/jZCxzYz9zX6TK7nqOaEG
fY6ZRu1ubKpTASih/IySLSHdA9HhNtgh42ZqYkO4HLMPBd32Qgbok2YA0iqK2Fsb
ezJ2DuJUnGLk5wyLyEau5cQ=
-----END PRIVATE KEY-----`;

      it('should allow to start a server using HTTPS', async () => {
        const options = { port, isSecured: true, certificate, privateKey };
        const secureAdapter = createAdapter(options);
        await secureAdapter.start(options);

        const res1 = await axios
          .create({
            httpsAgent: new https.Agent({
              rejectUnauthorized: false,
            }),
          })
          .get(`https://localhost:${port}/controller1/get/test1`);

        expect(res1.data).toEqual({
          param: 'test1',
          transformed: true,
        });

        await secureAdapter.stop();
      });
    });

    describe('requests that must not go through', () => {
      const calls: string[] = [];

      class OverlappingController extends AbstractController {
        @Delete('/items/:id')
        deleteOne(req: Request, res: Response) {
          calls.push(`deleteOne(${req.getParams().id})`);
          res.setBody('one');
        }

        @Delete('/items/all')
        deleteAll(_req: Request, res: Response) {
          calls.push('deleteAll');
          res.setBody('all');
        }

        @Get('/secret')
        secret(_req: Request, res: Response) {
          calls.push('secret');
          res.setBody('secret');
        }

        @Get('/failure')
        failure() {
          throw new Error('internal detail');
        }
      }

      // What an Express authentication middleware does: it gives an error to "next"
      const GuardMiddleware = createNativeMiddleware(
        (req: http.IncomingMessage, _res: http.ServerResponse, next: (error?: Error) => void) =>
          next(req.headers.authorization ? undefined : new Error('Unauthorized')),
      );

      async function request(method: 'get' | 'delete', path: string, env?: string) {
        const requestPort = await getPort();
        const a = new ExpressAdapter({ settings: {} }, new EventManager(), loggers, env);
        a.initialize({
          controllers: [new OverlappingController()],
          middlewares: path === '/secret' ? [new GuardMiddleware()] : [],
          options: { port: requestPort },
        });
        await a.start({ port: requestPort });
        try {
          return await axios[method](`http://localhost:${requestPort}${path}`, {
            validateStatus: () => true,
          });
        } finally {
          await a.stop();
        }
      }

      beforeEach(() => {
        calls.length = 0;
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
      });

      it('should not run the action when a native middleware gives an error to "next"', async () => {
        const res = await request('get', '/secret');

        expect(res.status).toEqual(500);
        expect(calls).toEqual([]);
      });

      it('should only run the action of the first route matching the request', async () => {
        const res = await request('delete', '/items/all');

        expect(res.data).toEqual('one');
        expect(calls).toEqual(['deleteOne(all)']);
      });

      it('should not send the stack trace of an unhandled error', async () => {
        const res = await request('get', '/failure');

        expect(res.status).toEqual(500);
        expect(res.data).not.toContain('internal detail');
        expect(res.data).not.toContain('at ');
      });

      it('should send the stack trace of an unhandled error in the "development" environment', async () => {
        const res = await request('get', '/failure', 'development');

        expect(res.status).toEqual(500);
        expect(res.data).toContain('internal detail');
      });

      it('should not keep the requests and the responses in memory', () => {
        // A request does not always reach the last handler: only weak references let them go
        const { requests, responses } = adapter as unknown as Record<string, unknown>;

        expect(requests).toBeInstanceOf(WeakMap);
        expect(responses).toBeInstanceOf(WeakMap);
      });
    });

    describe('logs', () => {
      const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

      class LoggingController extends AbstractController {
        @Get('/logged/:id')
        async logged(req: Request, res: Response) {
          loggers.bind({ userId: req.getParams().id });
          // Lets the other requests in
          await new Promise((resolve) => setTimeout(resolve, 10));
          loggers.getLogger('app').info('In the action');
          res.setBody('ok');
        }

        @Get('/slow')
        async slow() {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }

        @Get('/failure')
        failure() {
          throw new Error('internal detail');
        }
      }

      let logPort: number;
      let loggingAdapter: ExpressAdapter;
      const get = (path: string, options = {}) =>
        axios.get(`http://localhost:${logPort}${path}`, { validateStatus: () => true, ...options });
      const ended = (count = 1) =>
        vi.waitFor(() => {
          const requests = logged().filter(({ scope, message }) =>
            scope === 'webserver.request' && message !== 'Request failed',
          );
          expect(requests).toHaveLength(count);
          return requests;
        });

      beforeAll(async () => {
        logPort = await getPort();
        loggingAdapter = new ExpressAdapter({ settings: {} }, new EventManager(), loggers);
        loggingAdapter.initialize({
          controllers: [new LoggingController()],
          middlewares: [],
          options: { port: logPort },
        });
        await loggingAdapter.start({ port: logPort });
      });

      afterAll(async () => {
        await loggingAdapter.stop();
      });

      it('should log each request once it is answered, without its query string', async () => {
        await get('/logged/1?token=secret');

        expect(await ended()).toEqual([
          expect.objectContaining({
            level: 'info',
            scope: 'webserver.request',
            message: 'Request handled',
            requestId: expect.stringMatching(UUID),
            method: 'GET',
            path: '/logged/1',
            status: 200,
            durationMs: expect.any(Number),
          }),
        ]);
        expect(JSON.stringify(logged())).not.toContain('secret');
      });

      it('should log the status that was sent, whatever answered', async () => {
        await get('/unknown');

        expect(await ended()).toEqual([
          expect.objectContaining({ level: 'info', message: 'Request handled', status: 404 }),
        ]);
      });

      it('should give each request a branch of its own, shared by everything it goes through', async () => {
        await Promise.all([get('/logged/1'), get('/logged/2')]);
        const requests = await ended(2);
        const actions = logged().filter(({ message }) => message === 'In the action');

        // What the action logs carries what it bound, and the id of its own request
        expect(actions.map(({ userId }) => userId).sort()).toEqual(['1', '2']);
        actions.forEach((action) => {
          expect(action.requestId).toEqual(
            requests.find(({ path }) => path === `/logged/${action.userId}`)!.requestId,
          );
        });
        expect(requests[0].requestId).not.toEqual(requests[1].requestId);
      });

      it('should log the error nothing handled, and the request as failed', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        await get('/failure');
        const [request] = await ended();
        const failure = logged().find(({ message }) => message === 'Request failed')!;

        expect(failure).toEqual(
          expect.objectContaining({
            level: 'error',
            scope: 'webserver.request',
            requestId: request.requestId,
          }),
        );
        expect((failure.error as Error).message).toEqual('internal detail');
        expect(request).toEqual(
          expect.objectContaining({ level: 'error', message: 'Request handled', status: 500 }),
        );
      });

      it('should log a request the client did not wait for', async () => {
        await get('/slow', { signal: AbortSignal.timeout(20) }).catch(() => undefined);

        const [request] = await ended();
        expect(request).toEqual(
          expect.objectContaining({ level: 'warn', message: 'Request aborted', path: '/slow' }),
        );
        expect(request).not.toHaveProperty('status');
      });

      it('should log an error of the server once it is started', () => {
        const error = new Error('EMFILE');

        loggingAdapter.getNativeServer().emit('error', error);

        expect(logged()).toEqual([
          { level: 'error', scope: 'webserver-express', message: 'Server error', error },
        ]);
      });
    });

    describe('#getName', () => {
      it('should return the name of the adapter', () => {
        expect(adapter.getName()).toEqual(`express-${EXPRESS_VERSION}`);
      });
    });

    describe('#getNativeServer', () => {
      it('should return the native server once initialized', () => {
        expect(adapter.getNativeServer()).toBeInstanceOf(http.Server);
      });

      it('should throw an error if the adapter has not been initialized', () => {
        const notInitializedAdapter = createAdapter({ port }, false);

        expect(() => notInitializedAdapter.getNativeServer()).toThrow(
          'The server is not initialized yet.',
        );
      });
    });
  });
});
