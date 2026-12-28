import { describe, it, expect, expectTypeOf, afterEach, vi } from 'vitest';
import { EventEmitter, once } from 'events';
import net, { AddressInfo } from 'net';

import { Sandbox } from '@alliage/sandbox';
import getPort from 'get-port';
import nock from 'nock';

import {
  RouteDefinitions,
  ServerExitedError,
  TimeoutExceededError,
  WebserverSandbox,
} from '../index.js';

const servers: net.Server[] = [];

/**
 * What a started application looks like from the outside: something accepting connections
 */
async function listen(port = 0) {
  const server = net.createServer((socket) => socket.destroy()).listen(port, 'localhost');
  servers.push(server);
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
}

function createSandbox() {
  const dummySandbox = {
    run: vi.fn(),
  };
  const webserverSandbox = WebserverSandbox.create((dummySandbox as unknown) as Sandbox);

  return { webserverSandbox, dummySandbox };
}

/**
 * @param listenAfter Time the application takes to listen on the port it is given, in
 * milliseconds; never when undefined
 */
function startSandbox(options?: Parameters<WebserverSandbox['start']>[0], listenAfter?: number) {
  const { webserverSandbox, dummySandbox } = createSandbox();
  const dummyProcess = Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    kill: vi.fn(),
  });
  dummySandbox.run.mockImplementationOnce(([, port]: string[]) => {
    if (listenAfter !== undefined) {
      setTimeout(() => listen(Number(port)), listenAfter);
    }
    return {
      process: dummyProcess,
      waitCompletion: () => Promise.resolve(),
    };
  });
  const promise = webserverSandbox.start(options);

  return {
    webserverSandbox,
    dummyProcess,
    dummySandbox,
    promise,
  };
}

describe('webserver-sandbox', () => {
  afterEach(() => {
    servers.splice(0).forEach((server) => server.close());
    // A scope matching any port would otherwise take the requests of the next tests
    nock.cleanAll();
  });

  describe('WebserverSandbox', () => {
    describe('#start', () => {
      it('should use the sandbox to start the server', async () => {
        const port = await getPort();
        const { dummySandbox, promise } = startSandbox(
          {
            port,
            commandOptions: {
              env: { FOO: 'BAR' },
            },
          },
          0,
        );

        await promise;

        expect(dummySandbox.run).toHaveBeenCalledWith(['web', `${port}`, '--env=production'], {
          env: { FOO: 'BAR' },
        });
      });

      it('should wait for the server to accept connections, whatever it writes', async () => {
        const { dummyProcess, promise, webserverSandbox } = startSandbox({}, 200);
        // Let the sandbox run the application
        await vi.waitFor(() => expect(dummyProcess.listenerCount('close')).toEqual(1));
        const startedAt = Date.now();
        dummyProcess.stdout.emit('data', 'Webserver started - Listening on: 8080\n');

        expect(() => webserverSandbox.getClient()).toThrowError('Server has not been started yet.');
        await promise;

        expect(Date.now() - startedAt).toBeGreaterThanOrEqual(150);
        expect(() => webserverSandbox.getClient()).not.toThrow();
      });

      it('should raise a timeout error when the server takes to much time to start', async () => {
        const { dummyProcess, promise } = startSandbox({
          timeout: 100,
        });
        await vi.waitFor(() => expect(dummyProcess.listenerCount('close')).toEqual(1));

        dummyProcess.stdout.emit('data', 'test stdout');
        dummyProcess.stderr.emit('data', 'test stderr');

        let error: TimeoutExceededError;
        try {
          await promise;
        } catch (e) {
          error = e as TimeoutExceededError;
        }

        expect(error!).toBeInstanceOf(TimeoutExceededError);
        expect(error!.stdout).toEqual('test stdout');
        expect(error!.stderr).toEqual('test stderr');
      });

      it('should fail at once, with what the server wrote, when it exits before listening', async () => {
        const { dummyProcess, promise, webserverSandbox } = startSandbox({ timeout: 60000 });
        await vi.waitFor(() => expect(dummyProcess.listenerCount('close')).toEqual(1));

        dummyProcess.stdout.emit('data', 'test stdout');
        dummyProcess.stderr.emit('data', 'test stderr');
        dummyProcess.emit('close');

        const error: ServerExitedError = await promise.catch((e) => e);

        expect(error).toBeInstanceOf(ServerExitedError);
        expect(error.message).toEqual('Server exited before listening.');
        expect(error.stdout).toEqual('test stdout');
        expect(error.stderr).toEqual('test stderr');
        expect(() => webserverSandbox.getClient()).toThrowError('Server has not been started yet.');
      });

      it('should not run the server on a port that is already in use', async () => {
        const port = await listen();
        const { dummySandbox, promise } = startSandbox({ port });

        await expect(promise).rejects.toThrow(`Port ${port} is already in use.`);
        expect(dummySandbox.run).not.toHaveBeenCalled();
      });

      it('should not fail once started when the server stops', async () => {
        const { dummyProcess, promise } = startSandbox({ timeout: 100 }, 0);
        await promise;

        // Neither the end of the process nor the timeout is an error anymore
        dummyProcess.emit('close');
        await new Promise((resolve) => setTimeout(resolve, 150));
      });
    });

    describe('#getClient', () => {
      it('should return a client allowing to make request on the server', async () => {
        const port = await getPort();
        const { promise, webserverSandbox } = startSandbox({ port }, 0);
        await promise;

        const serverNock = nock(`http://localhost:${port}`).get('/test').reply(200, 'OK');

        const res = await webserverSandbox.getClient().get('/test');

        serverNock.done();
        expect(res.status).toEqual(200);
        expect(res.data).toEqual('OK');
      });

      it('should perform HTTPS requests if the server is secured', async () => {
        const port = await getPort();
        const { promise, webserverSandbox } = startSandbox({ port, isSecure: true }, 0);
        await promise;

        const serverNock = nock(`https://localhost:${port}`).get('/test').reply(200, 'OK');

        const res = await webserverSandbox.getClient().get('/test');

        serverNock.done();
        expect(res.status).toEqual(200);
        expect(res.data).toEqual('OK');
      });

      it('should choose a port by automatically if none is provided', async () => {
        const { promise, webserverSandbox } = startSandbox(undefined, 0);

        await promise;

        const serverNock = nock(/http:\/\/localhost:\d+/)
          .get('/test')
          .reply(200, 'OK');

        const res = await webserverSandbox.getClient().get('/test');

        serverNock.done();
        expect(res.status).toEqual(200);
        expect(res.data).toEqual('OK');
      });

      it('should throw an error if the sandbox is not started yet', () => {
        const { webserverSandbox } = createSandbox();

        expect(() => webserverSandbox.getClient()).toThrowError('Server has not been started yet.');
      });
    });

    describe('#routes', () => {
      type Api = {
        updatePost: {
          params: { id: number; slug: string };
          query: { notify?: boolean; tags?: string[] };
          body: { title: string };
          response: { id: number };
        };
        getHealth: { response: { status: string } };
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        deleteUsers: {};
      };

      // What the sandbox is given: where the routes are and, in their type, what they accept.
      // It may hold more, as a module exporting the routes of an application does.
      const definitions = ({
        updatePost: { method: 'PUT', path: '/api/users/:id/posts/:slug', summary: 'Updates' },
        getHealth: { method: 'GET', path: '/api/health' },
        deleteUsers: { method: 'DELETE', path: '/api/users' },
        somethingElse: undefined,
      } as unknown) as RouteDefinitions<Api>;

      async function startTypedSandbox() {
        const port = await getPort();
        const process = Object.assign(new EventEmitter(), {
          stdout: new EventEmitter(),
          stderr: new EventEmitter(),
        });
        // Typed by the definitions alone
        const webserverSandbox = new WebserverSandbox(
          ({
            // The application listens once it is run, as a real one does: listening on a
            // timer started before `start()` could win against its check that the port is
            // free, which then took the test's own server for something already there
            run: () => {
              setTimeout(() => listen(port), 0);
              return { process };
            },
          } as unknown) as Sandbox,
          definitions,
        );
        await webserverSandbox.start({ port });

        return { webserverSandbox, server: nock(`http://localhost:${port}`) };
      }

      it('should send the parameters, the query string and the body to the route', async () => {
        const { webserverSandbox, server } = await startTypedSandbox();
        let path: string | undefined;
        server
          .put(/.*/, { title: 'Hello' })
          .matchHeader('x-token', 'secret')
          .reply(201, (uri) => {
            path = uri;
            return { id: 1 };
          });

        const res = await webserverSandbox.routes.updatePost(
          {
            params: { id: 42, slug: 'a/b' },
            query: { notify: true, tags: ['x', 'y'] },
            body: { title: 'Hello' },
          },
          { headers: { 'x-token': 'secret' } },
        );

        server.done();
        // The parameters are encoded, the query string written as the REST API module reads it
        expect(path).toEqual('/api/users/42/posts/a%2Fb?notify=true&tags%5B%5D=x&tags%5B%5D=y');
        expect(res.status).toEqual(201);
        expect(res.data).toEqual({ id: 1 });
        expectTypeOf(res.data).toEqualTypeOf<{ id: number }>();
      });

      it('should not need an input for a route that requires none', async () => {
        const { webserverSandbox, server } = await startTypedSandbox();
        server.get('/api/health').reply(200, { status: 'ok' });

        const res = await webserverSandbox.routes.getHealth();

        server.done();
        expect(res.data).toEqual({ status: 'ok' });
        expectTypeOf(res.data).toEqualTypeOf<{ status: string }>();
      });

      it('should have no route when the sandbox is given none', () => {
        const { webserverSandbox } = createSandbox();

        expect(webserverSandbox.routes).toEqual({});
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        expectTypeOf(webserverSandbox.routes).toEqualTypeOf<{}>();
      });

      it('should throw an error if the sandbox is not started yet', () => {
        const webserverSandbox = WebserverSandbox.create({} as Sandbox, definitions);

        expect(() => webserverSandbox.routes.getHealth()).toThrow(
          'Server has not been started yet.',
        );
      });

      // Never called: what the compiler must refuse (`tsc -p packages/webserver-sandbox`)
      void ((sandbox: Sandbox, { routes } = new WebserverSandbox(sandbox, definitions)) => [
        // @ts-expect-error a route the application does not have
        routes.getUnknown(),
        // @ts-expect-error parameters and a body are required
        routes.updatePost(),
        routes.updatePost({
          // @ts-expect-error a parameter is missing
          params: { id: 42 },
          body: { title: 'Hello' },
        }),
        routes.updatePost({
          params: { id: 42, slug: 'a' },
          // @ts-expect-error not the type of the body
          body: { title: 42 },
        }),
        // @ts-expect-error a part the route does not have
        routes.getHealth({ body: {} }),
        // Nothing is known of a response the route does not describe
        routes.deleteUsers().then((res) => expectTypeOf(res.data).toBeUnknown()),
        // The routes can also be typed by hand, with plain definitions
        new WebserverSandbox<Pick<Api, 'getHealth'>>(sandbox, {
          getHealth: { method: 'GET', path: '/api/health' },
        }).routes.getHealth(),
        // @ts-expect-error a route is missing
        new WebserverSandbox<Api>(sandbox, { getHealth: definitions.getHealth }),
      ]);
    });

    describe('#getProcess', () => {
      it('should return the child process', async () => {
        const { dummyProcess, promise, webserverSandbox } = startSandbox({}, 0);

        await promise;
        expect(webserverSandbox.getProcess()).toBe(dummyProcess);
      });

      it('should throw an error if the sandbox is not started', () => {
        const { webserverSandbox } = createSandbox();

        expect(() => webserverSandbox.getProcess()).toThrowError(
          'Server has not been started yet.',
        );
      });
    });

    describe('#stop', () => {
      it('should stop the process', async () => {
        const { dummyProcess, promise, webserverSandbox } = startSandbox({}, 0);
        await promise;

        const stopPromise = webserverSandbox.stop();

        expect(dummyProcess.kill).toHaveBeenCalled();

        dummyProcess.emit('exit');

        await stopPromise;
      });
    });
  });
});
