import { execFileSync } from 'child_process';
import fs from 'fs';
import https from 'https';
import net from 'net';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Sandbox } from '@alliage/sandbox';
import { ServerExitedError, WebserverSandbox } from '@alliage/webserver-sandbox';

// Every value comes from the environment, so that each test starts the server it needs
const WEBSERVER_CONFIG = `
port: "$(WEB_PORT:number?8080)"
host: "$(WEB_HOST?localhost)"
isSecured: "$(WEB_SECURED:boolean)"
certificate: "$(WEB_CERTIFICATE?)"
privateKey: "$(WEB_PRIVATE_KEY?)"
`;

function getFreePort() {
  return new Promise<number>((resolve) => {
    const server = net.createServer().listen(0, () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

const hasOpenSSL = (() => {
  try {
    execFileSync('openssl', ['version']);
    return true;
  } catch {
    return false;
  }
})();

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });

  const webserverSandbox = new WebserverSandbox(sandbox);

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await webserverSandbox.stop();
    await sandbox.clear();
  });

  it('should install correctly the @alliage/webserver package', async () => {
    const { waitCompletion } = await sandbox.install(['@alliage/webserver', '--env=development']);

    await waitCompletion();
  });

  it('should install correctly the @alliage/webserver-express package', async () => {
    const { waitCompletion } = await sandbox.install([
      '@alliage/webserver-express',
      '--env=development',
    ]);

    await waitCompletion();
  });

  it('should start a webserver', async () => {
    await webserverSandbox.start();

    const res = await webserverSandbox.getClient().get('/');

    expect(res.status).toEqual(200);
    expect(res.data).toEqual({ message: 'Hello world!' });
  });

  it('should be able to read params in the URL', async () => {
    const res = await webserverSandbox.getClient().get('/test/foo/bar');

    expect(res.status).toEqual(200);
    expect(res.data).toEqual({ PARAM1: 'foo', PARAM2: 'bar' });
  });

  it('should be able to use a native middleware to parse a JSON request body', async () => {
    const res = await webserverSandbox
      .getClient()
      .post('/test-post', { param1: 'foo', param2: 'BAR' });

    expect(res.status).toEqual(200);
    expect(res.data).toEqual({ MESSAGE: 'foo BAR' });
  });

  it('should route the other HTTP methods', async () => {
    const client = webserverSandbox.getClient();

    const put = await client.put('/items/42', { name: 'foo' });
    expect(put.status).toEqual(200);
    expect(put.data).toEqual({ METHOD: 'PUT', ID: '42', ITEM: { name: 'foo' } });

    const del = await client.delete('/items/42');
    expect(del.status).toEqual(204);
    expect(del.data).toEqual('');

    const head = await client.head('/items');
    expect(head.status).toEqual(200);
    expect(head.headers['x-items-count']).toEqual('2');

    const options = await client.options('/items');
    expect(options.status).toEqual(204);
    expect(options.headers.allow).toEqual('HEAD, OPTIONS');
  });

  it('should give the actions the request, with what the middlewares stored in it', async () => {
    const res = await webserverSandbox
      .getClient()
      .get('/request?search=foo&tags=a&tags=b', {
        headers: { 'X-Test': 'test', 'X-Request-Id': 'request-1' },
      });

    expect(res.status).toEqual(200);
    expect(res.data).toEqual({
      METHOD: 'GET',
      PATH: '/request',
      QUERY: { search: 'foo', tags: ['a', 'b'] },
      HEADER: 'test',
      SECURE: false,
      REQUESTID: 'request-1',
      ADAPTER: 'express',
    });
    expect(res.headers['x-request-id']).toEqual('request-1');
  });

  it('should send the status, the headers and the cookies set on the response', async () => {
    const res = await webserverSandbox.getClient().get('/response');

    expect(res.status).toEqual(201);
    expect(res.data).toEqual({ CREATED: true });
    expect(res.headers['x-custom']).toEqual('custom');
    expect(res.headers['set-cookie']).toEqual(['flavor=chocolate; Path=/; HttpOnly']);
  });

  it('should apply the settings of the Express adapter', async () => {
    const res = await webserverSandbox.getClient().get('/');

    // "x-powered-by: false" in config/webserver-express.yaml
    expect(res.headers).not.toHaveProperty('x-powered-by');
  });

  it('should redirect', async () => {
    const res = await webserverSandbox
      .getClient()
      .get('/redirect', { maxRedirects: 0, validateStatus: () => true });

    expect(res.status).toEqual(302);
    expect(res.headers.location).toEqual('/');
  });

  it('should answer with a 404 when no route matches', async () => {
    const res = await webserverSandbox
      .getClient()
      .get('/unknown', { validateStatus: () => true });

    expect(res.status).toEqual(404);
    expect(res.data).toEqual('Not found');
  });

  it('should hand the errors of the actions to the error middlewares', async () => {
    const res = await webserverSandbox.getClient().get('/error', { validateStatus: () => true });

    expect(res.status).toEqual(500);
    expect(res.data).toEqual({ error: 'Something went wrong' });
  });

  it('should hand the errors of a native middleware to the error middlewares', async () => {
    const res = await webserverSandbox.getClient().post('/test-post', '{oops', {
      headers: { 'Content-Type': 'application/json' },
      // Sent as it is: axios would turn it into a valid JSON string
      transformRequest: [(data) => data],
      validateStatus: () => true,
    });

    // The error of body-parser, not the one of an action that got no body
    expect(res.status).toEqual(400);
    expect(res.data).toEqual({ error: expect.stringContaining('JSON') });
  });

  it('should apply a middleware after the ones it names, whatever is loaded between them', async () => {
    const res = await webserverSandbox
      .getClient()
      .get('/request', { headers: { 'X-Request-Id': 'request-2' } });

    expect(res.headers['x-audit']).toEqual('request request-2');
  });

  it('should emit the events of the adapter around each request', async () => {
    const client = webserverSandbox.getClient();
    await client.get('/events');

    await client.get('/test/foo/bar');
    await client.get('/unknown', { validateStatus: () => true });
    await client.get('/error', { validateStatus: () => true });

    expect((await client.get('/events')).data).toEqual({
      EVENTS: [
        ['PRE_REQUEST', '/test/foo/bar'],
        ['PRE_CONTROLLER', '/test/foo/bar'],
        ['POST_CONTROLLER', '/test/foo/bar'],
        ['POST_REQUEST', '/test/foo/bar'],
        ['PRE_REQUEST', '/unknown'],
        ['NOT_FOUND', '/unknown'],
        ['POST_REQUEST', '/unknown'],
        // The action threw: no POST_CONTROLLER
        ['PRE_REQUEST', '/error'],
        ['PRE_CONTROLLER', '/error'],
        ['POST_REQUEST', '/error'],
      ],
    });
  });

  it('should let a listener of PRE_REQUEST answer by itself', async () => {
    const res = await webserverSandbox.getClient().get('/answered-by-a-listener');

    expect(res.status).toEqual(202);
    expect(res.data).toEqual({ answeredBy: 'listener' });
  });

  it('should call the action with the arguments a listener of PRE_CONTROLLER set', async () => {
    const res = await webserverSandbox.getClient().get('/arguments');

    expect(res.data).toEqual({ EXTRA: 'added by a listener' });
  });

  it('should give what the action returned to the listeners of POST_CONTROLLER', async () => {
    const res = await webserverSandbox.getClient().get('/returned');

    expect(res.data).toEqual({ RETURNED: true });
  });

  describe('Server configuration', () => {
    beforeAll(() => {
      fs.writeFileSync(`${sandbox.getPath()}/config/webserver.yaml`, WEBSERVER_CONFIG);
    });

    it('should listen on the port and the host of the configuration, and stop on a signal', async () => {
      const port = await getFreePort();
      const { process: child } = sandbox.run(['web'], {
        env: { WEB_PORT: port.toString(), WEB_HOST: '127.0.0.1' },
      });
      let stdout = '';
      let stderr = '';
      child.stderr!.on('data', (chunk) => {
        stderr += chunk;
      });
      await new Promise<void>((resolve) => {
        child.stdout!.on('data', (chunk) => {
          stdout += chunk;
          // Written by the application itself, on SERVER_STARTED
          if (stdout.includes('Webserver listening')) {
            resolve();
          }
        });
      });

      try {
        const res = await fetch(`http://127.0.0.1:${port}/`);
        expect(await res.json()).toEqual({ message: 'Hello world!' });
      } finally {
        // The signal goes to the server itself, whatever wraps it
        process.kill(Number(/pid: (\d+)/.exec(stdout)![1]), 'SIGTERM');
        await new Promise((resolve) => {
          child.on('close', resolve);
        });
      }

      // One line per SERVER_* event, and nothing else: the standard output is the application's
      expect(stdout.replace(/pid: \d+/, 'pid: <pid>')).toEqual(
        [
          `Webserver initialized (listening: false, port: ${port})`,
          'Webserver listening (host: 127.0.0.1, pid: <pid>)',
          'Webserver stopped',
          '',
        ].join('\n'),
      );
      // The web process only logs, and the logs are silent here
      expect(stderr).toEqual('');
      expect(child.exitCode).toBe(0);
      await expect(fetch(`http://127.0.0.1:${port}/`)).rejects.toThrow();
    });

    it('should tell the story of the server, and of each request under its own id', async () => {
      const port = await getFreePort();
      const { process: child } = sandbox.run(['web'], {
        env: { WEB_PORT: port.toString(), WEB_HOST: '127.0.0.1', LOG_LEVEL: 'debug' },
      });
      let stdout = '';
      let stderr = '';
      child.stderr!.on('data', (chunk) => {
        stderr += chunk;
      });
      await new Promise<void>((resolve) => {
        child.stdout!.on('data', (chunk) => {
          stdout += chunk;
          // Written by the application itself, on SERVER_STARTED
          if (stdout.includes('Webserver listening')) {
            resolve();
          }
        });
      });

      try {
        await fetch(`http://127.0.0.1:${port}/logged/ada?token=secret`);
        await fetch(`http://127.0.0.1:${port}/logged/linus`);
        await fetch(`http://127.0.0.1:${port}/unknown`);
      } finally {
        process.kill(Number(/pid: (\d+)/.exec(stdout)![1]), 'SIGTERM');
        await new Promise((resolve) => {
          child.on('close', resolve);
        });
      }

      const records = stderr
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
      const find = (message: string) => records.filter((record) => record.message === message);

      // What the server is made of, then that it listens: never its options as a whole
      expect(find('Route mapped')).toContainEqual(
        expect.objectContaining({
          level: 'debug',
          scope: 'webserver',
          method: 'GET',
          path: '/logged/:name',
          controller: 'LoggingController',
        }),
      );
      expect(find('Middlewares ordered')[0].middlewares).toContain('AuditMiddlewareServiceWrapper');
      expect(find('Server started')).toEqual([
        {
          level: 'info',
          time: expect.any(String),
          scope: 'webserver',
          adapter: 'express',
          port,
          host: '127.0.0.1',
          secured: false,
          message: 'Server started',
        },
      ]);

      // One line per request, with the status that was sent and without the query string
      const requests = records.filter(({ scope }) => scope === 'webserver.request');
      expect(
        requests.map(({ level, message, method, path, status }) => ({ level, message, method, path, status })),
      ).toEqual([
        { level: 'info', message: 'Request handled', method: 'GET', path: '/logged/ada', status: 200 },
        { level: 'info', message: 'Request handled', method: 'GET', path: '/logged/linus', status: 200 },
        { level: 'info', message: 'Request handled', method: 'GET', path: '/unknown', status: 404 },
      ]);
      expect(stderr).not.toContain('secret');

      // What a service logs during a request carries the id of that request
      const [ada, linus] = find('In the action');
      expect(ada).toEqual(
        expect.objectContaining({ scope: 'app.web', name: 'ada', requestId: requests[0].requestId }),
      );
      expect(linus).toEqual(
        expect.objectContaining({ scope: 'app.web', name: 'linus', requestId: requests[1].requestId }),
      );
      expect(ada.requestId).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
      expect(ada.requestId).not.toEqual(linus.requestId);

      // The end, in order
      expect(
        records
          .slice(records.findIndex(({ message }) => message === 'Process stopping'))
          .map(({ scope, message }) => `${scope}: ${message}`),
      ).toEqual([
        'process-manager: Process stopping',
        'webserver: Server stopped',
        'lifecycle: Script done',
        'process-manager: Process stopped',
      ]);
      expect(find('Process stopping')[0].reason).toEqual('SIGTERM');
      expect(child.exitCode).toBe(0);
    });

    it('should report what the application wrote when the server does not start', async () => {
      const failingWebserverSandbox = new WebserverSandbox(sandbox);

      // Far below the timeout: the sandbox does not wait for a server that has exited
      const error = await failingWebserverSandbox
        .start({ timeout: 60000, commandOptions: { env: { WEB_PORT: 'not-a-number' } } })
        .catch((e) => e);

      expect(error).toBeInstanceOf(ServerExitedError);
      expect(error.stdout).toEqual('');
      expect(error.stderr).toContain('ConfigurationSchemaValidationError');
      expect(error.stderr).toContain('config/webserver.yaml');
      expect(() => failingWebserverSandbox.getClient()).toThrow('Server has not been started yet.');
    });

    it.skipIf(!hasOpenSSL)('should serve HTTPS with the certificate of the configuration', async () => {
      const directory = fs.mkdtempSync(`${sandbox.getPath()}/tls-`);
      execFileSync(
        'openssl',
        [
          ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost'],
          ...['-keyout', `${directory}/key.pem`, '-out', `${directory}/certificate.pem`],
        ],
        { stdio: 'ignore' },
      );
      const secureWebserverSandbox = new WebserverSandbox(sandbox);

      await secureWebserverSandbox.start({
        isSecure: true,
        commandOptions: {
          env: {
            WEB_SECURED: 'true',
            WEB_CERTIFICATE: fs.readFileSync(`${directory}/certificate.pem`).toString(),
            WEB_PRIVATE_KEY: fs.readFileSync(`${directory}/key.pem`).toString(),
          },
        },
      });
      try {
        const res = await secureWebserverSandbox.getClient().get('/request', {
          // The certificate is self-signed
          httpsAgent: new https.Agent({ rejectUnauthorized: false }),
        });

        expect(res.status).toEqual(200);
        expect(res.data).toEqual(expect.objectContaining({ SECURE: true }));
      } finally {
        await secureWebserverSandbox.stop();
      }
    });
  });
});
