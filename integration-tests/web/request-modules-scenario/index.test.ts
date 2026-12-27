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

  describe('Guards', () => {
    beforeAll(async () => {
      try {
        await webserverSandbox.start();
      } catch (error) {
        console.error(error);
        throw error;
      }
    });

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
});
