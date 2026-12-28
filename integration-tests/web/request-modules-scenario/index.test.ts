import fs from 'fs';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Sandbox } from '@alliage/sandbox';
import { WebserverSandbox } from '@alliage/webserver-sandbox';

import { execute } from '../../helpers.js';

// What the modules acting on the PRE_CONTROLLER event do to a request, in a real application
describe('Request modules scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });
  const webserverSandbox = new WebserverSandbox(sandbox);
  // The status is what the tests are about: no response is an error for the client
  const request = (method: string, url: string, headers: Record<string, string> = {}) =>
    webserverSandbox.getClient().request({ method, url, headers, validateStatus: () => true });
  const as = (user: string) => ({ Authorization: `Bearer ${user}` });

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await webserverSandbox.stop();
    await sandbox.clear();
  });

  it('should install the @alliage/guard package', async () => {
    const { exitCode } = await execute(sandbox, 'install', ['@alliage/guard', '--env=development']);

    expect(exitCode).toBe(0);
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/guard': expect.objectContaining({
          module: '@alliage/guard',
          deps: ['@alliage/di', '@alliage/lifecycle', '@alliage/logger', '@alliage/webserver'],
          envs: [],
        }),
      }),
    );
  });

  it('should install the @alliage/throttler package and create its configuration file', async () => {
    const { exitCode } = await execute(sandbox, 'install', [
      '@alliage/throttler',
      '--env=development',
    ]);

    expect(exitCode).toBe(0);
    // A hundred requests a minute for each route and each client: what the tests below run with
    expect(fs.readFileSync(`${sandbox.getPath()}/config/throttler.yaml`).toString()).toEqual(
      fs.readFileSync(`${__dirname}/../../../packages/throttler/base-files/config.yaml`).toString(),
    );
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/throttler': expect.objectContaining({
          module: '@alliage/throttler',
          deps: [
            '@alliage/config-loader',
            '@alliage/di',
            '@alliage/lifecycle',
            '@alliage/module-installer',
            '@alliage/logger',
            '@alliage/webserver',
          ],
          envs: [],
        }),
      }),
    );
  });

  it('should install the @alliage/cache, @alliage/response-cache and @alliage/rest-api packages', async () => {
    // The cache first: the response cache depends on it
    for (const name of ['@alliage/cache', '@alliage/response-cache', '@alliage/rest-api']) {
      expect((await execute(sandbox, 'install', [name, '--env=development'])).exitCode).toBe(0);
    }

    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/response-cache': expect.objectContaining({
          module: '@alliage/response-cache',
          deps: [
            '@alliage/di',
            '@alliage/lifecycle',
            '@alliage/logger',
            '@alliage/webserver',
            '@alliage/cache',
          ],
          envs: [],
        }),
      }),
    );
  });

  it('should start the server with the modules it installed', async () => {
    try {
      await webserverSandbox.start();
    } catch (error) {
      console.error(error);
      throw error;
    }
  });

  describe('Guards', () => {
    it('should let a request reach an action nothing guards', async () => {
      const res = await request('GET', '/public');

      expect(res.status).toEqual(200);
      expect(res.data).toEqual('public');
    });

    it('should ask a global guard for every action', async () => {
      const res = await request('GET', '/public', { 'X-Client': 'blocked' });

      expect(res.status).toEqual(403);
      expect(res.data).toEqual('Forbidden');
    });

    it('should ask the guard of a controller for each of its actions, after the middlewares', async () => {
      const anonymous = await request('GET', '/account');
      // The status and the header of the guard, the standard text of the status
      expect(anonymous.status).toEqual(401);
      expect(anonymous.data).toEqual('Unauthorized');
      expect(anonymous.headers['www-authenticate']).toEqual('Bearer');

      // The user the guard looks for is the one the authentication middleware found
      const authenticated = await request('GET', '/account', as('jane:member'));
      expect(authenticated.status).toEqual(200);
      expect(authenticated.data).toEqual({ name: 'jane' });
    });

    it('should ask the guards of the controller before those of the action', async () => {
      // Without a user, the guard of the action would fail: it is never asked
      expect((await request('DELETE', '/account/1')).status).toEqual(401);

      const member = await request('DELETE', '/account/1', as('jane:member'));
      expect(member.status).toEqual(403);
      expect(member.data).toEqual('Forbidden');

      // The roles are what the action is decorated with, read by the guard
      expect((await request('DELETE', '/account/1', as('john:owner'))).status).toEqual(204);
      expect((await request('DELETE', '/account/1', as('root:admin'))).status).toEqual(204);
    });

    it('should answer what a listener of the DENIED event made of the refusal', async () => {
      const res = await request('DELETE', '/account/1', {
        ...as('jane:member'),
        Accept: 'application/json',
      });

      expect(res.status).toEqual(403);
      expect(res.data).toEqual({ message: 'Forbidden', guard: expect.stringContaining('RoleGuard') });
    });

    it('should not have run the actions of the requests it refused', async () => {
      const res = await request('GET', '/calls');

      expect(res.data).toEqual({ public: 1, show: 1, delete: 2 });
    });
  });

  describe('Throttler', () => {
    it('should tell a client where it stands, with the limits of the configuration', async () => {
      const res = await request('GET', '/public');

      expect(res.status).toEqual(200);
      // The third request of this client to this route: the tests of the guards sent two, and
      // the one a guard refused was counted like the other
      expect(res.headers['ratelimit-limit']).toEqual('100');
      expect(res.headers['ratelimit-remaining']).toEqual('97');
      expect(Number(res.headers['ratelimit-reset'])).toBeGreaterThan(0);
      expect(Number(res.headers['ratelimit-reset'])).toBeLessThanOrEqual(60);
    });

    it('should answer with a 429, without running the action, once the limit of an action is exceeded', async () => {
      const [first, second, third] = [
        await request('GET', '/limited'),
        await request('GET', '/limited'),
        await request('GET', '/limited'),
      ];

      expect([first.status, second.status, third.status]).toEqual([200, 200, 429]);
      expect(first.headers['ratelimit-limit']).toEqual('2');
      expect([first, second, third].map((res) => res.headers['ratelimit-remaining'])).toEqual([
        '1',
        '0',
        '0',
      ]);
      expect(third.data).toEqual('Too Many Requests');
      expect(Number(third.headers['retry-after'])).toBeGreaterThan(0);
      expect((await request('GET', '/calls')).data.limited).toEqual(2);
    });

    it('should count apart the clients a listener of the PRE_CHECK event tells apart', async () => {
      const res = await request('GET', '/limited', { 'X-Api-Key': 'other-client' });

      expect(res.status).toEqual(200);
      expect(res.headers['ratelimit-remaining']).toEqual('1');
    });

    it('should not limit an action that is exempted', async () => {
      const res = await request('GET', '/unlimited');

      expect(res.status).toEqual(200);
      expect(res.headers['ratelimit-limit']).toBeUndefined();
    });

    it('should count the requests the guards refuse, and answer before them', async () => {
      // Without a user, the guard refuses each of them; the third one does not reach it
      const statuses = [
        (await request('GET', '/vault')).status,
        (await request('GET', '/vault')).status,
        (await request('GET', '/vault')).status,
      ];

      expect(statuses).toEqual([401, 401, 429]);
    });

    it('should count the requests that match no route', async () => {
      const res = await request('GET', '/nowhere');

      expect(res.status).toEqual(404);
      expect(res.headers['ratelimit-limit']).toEqual('100');
      expect(res.headers['ratelimit-remaining']).toEqual('99');
    });
  });

  describe('Response cache', () => {
    it('should answer with the response an action gave before, without running it again', async () => {
      const [first, second] = [
        await request('GET', '/cached/report'),
        await request('GET', '/cached/report'),
      ];

      expect(first.status).toEqual(200);
      expect(first.data).toEqual({ run: 1, page: null });
      expect(second.status).toEqual(200);
      expect(second.data).toEqual(first.data);
      expect(second.headers['content-type']).toEqual(first.headers['content-type']);
      // A request answered from the cache is counted like the others
      expect([first, second].map((res) => res.headers['ratelimit-remaining'])).toEqual([
        '99',
        '98',
      ]);
    });

    it('should cache the requests of another query string apart', async () => {
      const res = await request('GET', '/cached/report?page=2');

      expect(res.data).toEqual({ run: 2, page: '2' });
      expect((await request('GET', '/cached/report?page=2')).data).toEqual(res.data);
    });

    it('should cache apart the requests that differ by a header the response depends on', async () => {
      const greet = (language: string) =>
        request('GET', '/cached/greeting', { 'Accept-Language': language });

      const french = await greet('fr');
      expect(french.data).toEqual('Bonjour');
      expect(french.headers.vary).toContain('Accept-Language');
      expect((await greet('en')).data).toEqual('Hello');
      expect((await greet('fr')).data).toEqual('Bonjour');
      expect((await request('GET', '/calls')).data.greeting).toEqual(2);
    });

    it('should leave the requests with credentials out of the cache, unless the action says otherwise', async () => {
      // "/cached/report" is in the cache, and says nothing about who it is for
      const [first, second] = [
        await request('GET', '/cached/report', as('jane:member')),
        await request('GET', '/cached/report', as('jane:member')),
      ];
      expect([first.data.run, second.data.run]).toEqual([3, 4]);
      // Nor were they cached for the others
      expect((await request('GET', '/cached/report')).data.run).toEqual(1);

      // An action that lists the credentials caches one response for each
      const profile = (user: string) => request('GET', '/cached/profile', as(user));
      expect((await profile('jane:member')).data).toEqual({ name: 'jane', run: 1 });
      expect((await profile('john:owner')).data).toEqual({ name: 'john', run: 2 });
      expect((await profile('jane:member')).data).toEqual({ name: 'jane', run: 1 });
    });

    it('should only give a cached response to who the guards let through', async () => {
      const first = await request('GET', '/cached/secret', as('jane:member'));
      expect(first.data).toEqual({ secret: 42, readBy: 'jane' });

      // It is in the cache, and it is not for a request the guard refuses
      const anonymous = await request('GET', '/cached/secret');
      expect(anonymous.status).toEqual(401);
      expect(anonymous.data).toEqual('Unauthorized');

      // The action says its response is the same for everyone the guard lets through
      expect((await request('GET', '/cached/secret', as('john:owner'))).data).toEqual(first.data);
    });
  });

  describe('With a REST API', () => {
    const validations = async () => (await request('GET', '/calls')).data.validation ?? 0;

    it('should not validate a request a guard refuses', async () => {
      // Refused and invalid: the refusal is the answer, and what is wrong with it is not told
      const res = await request('GET', '/api/products/not-a-number');

      expect(res.status).toEqual(401);
      expect(await validations()).toEqual(0);
    });

    it('should validate the request the guards let through, and answer with what the action returns', async () => {
      const invalid = await request('GET', '/api/products/not-a-number', as('jane:member'));
      expect(invalid.status).toEqual(400);

      const res = await request('GET', '/api/products/12', as('jane:member'));
      expect(res.status).toEqual(200);
      expect(res.data).toEqual({ id: 12, run: 1 });
      // The limit of this action, not the one of the configuration: the action is a property
      // of its controller, and the decorators of the three modules were all read on it
      expect(res.headers['ratelimit-limit']).toEqual('50');
      expect(await validations()).toEqual(2);
    });

    it('should answer from the cache without validating the request nor running the action', async () => {
      const res = await request('GET', '/api/products/12', as('jane:member'));

      expect(res.status).toEqual(200);
      expect(res.data).toEqual({ id: 12, run: 1 });
      expect(res.headers['content-type']).toContain('application/json');
      expect(await validations()).toEqual(2);
    });

    it('should have logged no error for the requests the modules answered by themselves', async () => {
      // A second server, for its logs: the first one is silent
      const logging = new WebserverSandbox(sandbox);
      await logging.start({ commandOptions: { env: { LOG_LEVEL: 'debug' } } });
      let stderr = '';
      logging.getProcess().stderr!.on('data', (chunk) => {
        stderr += chunk;
      });
      const client = logging.getClient();

      await client.get('/api/products/not-a-number', { validateStatus: () => true });
      await client.get('/api/products/7', { headers: as('jane:member') });
      await client.get('/api/products/7', { headers: as('jane:member') });
      await logging.stop();

      const records = stderr
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
      expect(records.filter((record) => record.level === 'error')).toEqual([]);
      expect(
        records
          .filter((record) => ['guard', 'response-cache'].includes(record.scope))
          .map((record) => record.message),
      ).toEqual(['Request denied', 'Response cached', 'Response served from cache']);
    });
  });
});
