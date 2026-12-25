import { once } from 'events';
import * as http from 'http';
import { AddressInfo } from 'net';

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AbstractRequest, AbstractResponse, HTTP_METHOD, RequestHandler } from '@alliage/webserver';
import { adapterConformanceCases } from '@alliage/webserver-sandbox';

import { ADAPTER_NAME, ExpressAdapter } from '../index.js';
import { Request } from '../../network/request.js';
import { Response } from '../../network/response.js';

describe('webserver-express/adapter', () => {
  describe('ExpressAdapter', () => {
    /**
     * Sends a request to what the adapter builds
     */
    async function request(adapter: ExpressAdapter, path: string, handle: RequestHandler) {
      const server = http
        .createServer(
          adapter.createRequestListener({
            routes: [{ method: HTTP_METHOD.GET, path: '/items/:id', handle }],
            fallback: handle,
          }),
        )
        .listen(0);
      await once(server, 'listening');
      try {
        return await fetch(`http://localhost:${(server.address() as AddressInfo).port}${path}`);
      } finally {
        server.close();
        server.closeAllConnections();
      }
    }

    const end: RequestHandler = async (_request, response) => response.end();

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    describe('#getName', () => {
      it('should return a name that does not depend on the version of Express', () => {
        expect(new ExpressAdapter({ settings: {} }).getName()).toEqual('express');
        expect(ADAPTER_NAME).toEqual('express');
      });
    });

    describe('#createRequestListener', () => {
      // What the webserver module expects from any adapter
      it.each(adapterConformanceCases)('should be an adapter that $name', async ({ run }) => {
        await run(() => new ExpressAdapter({ settings: {} }));
      });

      it.each(['/items/42', '/unknown'])(
        'should give the request and the response of Express to the handlers (%s)',
        async (path) => {
          const exchanges: [AbstractRequest, AbstractResponse][] = [];

          await request(new ExpressAdapter({ settings: {} }), path, async (req, res) => {
            exchanges.push([req, res]);
            res.end();
          });

          expect(exchanges).toEqual([[expect.any(Request), expect.any(Response)]]);
        },
      );

      it('should apply the settings of the configuration to Express', async () => {
        const withSetting = (value: boolean) =>
          request(new ExpressAdapter({ settings: { 'x-powered-by': value } }), '/', end);

        expect((await withSetting(true)).headers.get('X-Powered-By')).toEqual('Express');
        expect((await withSetting(false)).headers.get('X-Powered-By')).toBeNull();
      });

      // Express refuses by itself a URL it cannot decode, and logs it: the request reaches no handler
      it.each([[undefined], ['production'], ['staging']])(
        'should not let Express send the stack trace of its own errors in the "%s" environment',
        async (env) => {
          const res = await request(new ExpressAdapter({ settings: {} }, env), '/items/%E0%A4%A', end);

          expect(res.status).toEqual(400);
          expect(await res.text()).not.toContain('URIError');
        },
      );

      it('should let Express send the stack trace of its own errors in the "development" environment', async () => {
        const res = await request(
          new ExpressAdapter({ settings: {} }, 'development'),
          '/items/%E0%A4%A',
          end,
        );

        expect(res.status).toEqual(400);
        expect(await res.text()).toContain('URIError');
      });
    });
  });
});
