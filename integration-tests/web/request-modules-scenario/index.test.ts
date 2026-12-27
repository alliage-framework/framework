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
});
