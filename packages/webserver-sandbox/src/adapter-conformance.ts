import assert from 'assert/strict';
import { once } from 'events';
import http from 'http';
import { AddressInfo } from 'net';

import {
  AbstractAdapter,
  AbstractRequest,
  AbstractResponse,
  BodyAlreadySetError,
  HTTP_METHOD,
  RequestHandler,
} from '@alliage/webserver';

export interface AdapterConformanceCase {
  name: string;
  /**
   * Rejects with what the adapter got wrong
   * @param createAdapter Called once: the case builds one request listener
   */
  run(createAdapter: () => AbstractAdapter): Promise<void>;
}

type Handle = (request: AbstractRequest, response: AbstractResponse) => unknown;
type Route = [method: HTTP_METHOD, path: string, handle: Handle];

/**
 * Serves what the adapter builds, the way the web process does, while `exchange` runs
 */
async function serve(
  createAdapter: () => AbstractAdapter,
  routes: Route[],
  fallback: Handle,
  exchange: (url: string) => Promise<unknown>,
) {
  const errors: unknown[] = [];
  // Like the handlers of the web process: never rejects, always ends the response
  const handler =
    (handle: Handle): RequestHandler =>
    async (request, response) => {
      try {
        await handle(request, response);
      } catch (error) {
        errors.push(error);
      }
      response.end();
    };

  const listener = await createAdapter().createRequestListener({
    routes: routes.map(([method, path, handle]) => ({ method, path, handle: handler(handle) })),
    fallback: handler(fallback),
  });
  const server = http.createServer(listener).listen(0);
  await once(server, 'listening');
  await exchange(`http://localhost:${(server.address() as AddressInfo).port}`).catch((error) =>
    errors.push(error),
  );
  server.close();
  server.closeAllConnections();

  // What a handler saw comes first: it is the cause of what the client got
  if (errors.length > 0) {
    throw errors[0];
  }
}

/**
 * A case made of one request, answered by `handle` whatever its method and path
 */
const exchange = (
  name: string,
  [path, init]: [path: string, init?: RequestInit],
  handle: Handle,
  check: (res: Response) => unknown = () => undefined,
): AdapterConformanceCase => ({
  name,
  run: (createAdapter) =>
    serve(createAdapter, [], handle, async (url) => check(await fetch(`${url}${path}`, init))),
});

const recorder = () => {
  const calls: string[] = [];
  const record =
    (name: string): Handle =>
    () => {
      calls.push(name);
    };
  return { calls, record };
};

/**
 * What an adapter owes to the webserver module, whatever its engine: run each case against
 * the adapter, in the test runner of your choice.
 *
 * Not covered, because the answer belongs to the engine and to its settings: content
 * negotiation, request cookies, freshness, proxies, attachments.
 */
export const adapterConformanceCases: AdapterConformanceCase[] = [
  {
    name: 'gives a request to the first route matching its method and path, once',
    run: (createAdapter) => {
      const { calls, record } = recorder();
      return serve(
        createAdapter,
        [
          [HTTP_METHOD.GET, '/items/:id', record('GET /items/:id')],
          [HTTP_METHOD.GET, '/items/all', record('GET /items/all')],
          [HTTP_METHOD.POST, '/items/:id', record('POST /items/:id')],
          [HTTP_METHOD.GET, '/', record('GET /')],
        ],
        record('fallback'),
        async (url) => {
          await fetch(`${url}/items/all`);
          await fetch(`${url}/items/42`, { method: 'POST' });
          await fetch(`${url}/?search=foo`);

          assert.deepEqual(calls, ['GET /items/:id', 'POST /items/:id', 'GET /']);
        },
      );
    },
  },
  {
    name: 'gives the requests no route matches to the fallback, without answering them itself',
    run: (createAdapter) => {
      const { calls, record } = recorder();
      return serve(
        createAdapter,
        [[HTTP_METHOD.GET, '/items/:id', record('GET /items/:id')]],
        record('fallback'),
        async (url) => {
          await fetch(`${url}/unknown`);
          await fetch(`${url}/items/42`, { method: 'DELETE' });
          await fetch(`${url}/items/42/details`);

          assert.deepEqual(calls, ['fallback', 'fallback', 'fallback']);
        },
      );
    },
  },
  {
    name: 'puts the ":name" parameters of the path, decoded, in the request',
    run: (createAdapter) =>
      serve(
        createAdapter,
        [
          [
            HTTP_METHOD.GET,
            '/users/:userId/posts/:postId',
            (request) => {
              assert.deepEqual(
                { ...request.getParams() },
                { userId: '7', postId: 'hello world' },
              );
            },
          ],
        ],
        () => assert.fail('The route did not match'),
        (url) => fetch(`${url}/users/7/posts/hello%20world`),
      ),
  },
  exchange(
    'exposes the method, the URL, the path and the headers of the request',
    ['/things/1?search=foo', { method: 'PUT', headers: { 'X-Test': 'test' } }],
    (request) => {
      assert.equal(request.getMethod(), HTTP_METHOD.PUT);
      assert.equal(request.getOriginalUrl(), '/things/1?search=foo');
      assert.equal(request.getPath(), '/things/1');
      assert.equal(request.getHeader('X-Test'), 'test');
      assert.equal(request.getHeader('X-Unknown'), undefined);
      assert.equal(request.getHeaders()['x-test'], 'test');
      assert.equal(request.getProtocol(), 'http');
      assert.equal(request.isSecure(), false);
      assert.equal(request.getHostName(), 'localhost');
      assert.ok(request.getNativeRequest() instanceof http.IncomingMessage);
    },
  ),
  exchange('parses the query string', ['/?search=foo&tags=a&tags=b'], (request) => {
    assert.deepEqual({ ...request.getQuery() }, { search: 'foo', tags: ['a', 'b'] });
  }),
  exchange(
    'leaves the body to the middlewares: unread in the stream, kept once it is set',
    ['/', { method: 'POST', body: '{"name":"foo"}', headers: { 'Content-Type': 'application/json' } }],
    async (request) => {
      assert.equal(request.getBody(), undefined);

      const chunks: Buffer[] = [];
      for await (const chunk of request.getReadableStream()) {
        chunks.push(chunk);
      }
      assert.equal(Buffer.concat(chunks).toString(), '{"name":"foo"}');

      assert.equal(request.setBody({ name: 'foo' }), request);
      assert.deepEqual(request.getBody(), { name: 'foo' });
    },
  ),
  exchange('keeps what is stored in the request', ['/'], (request) => {
    assert.equal(request.getExtraPayload('conformance_unknown'), undefined);
    assert.equal(request.setExtraPayload('conformance_user', { id: 1 }), request);
    assert.deepEqual(request.getExtraPayload('conformance_user'), { id: 1 });
  }),
  exchange(
    'sends the status, the headers and the body set on the response when it ends',
    ['/'],
    (_request, response) => {
      response
        .setStatus(201)
        .setHeader('X-Custom', 'custom')
        .setHeader('X-Removed', 'removed')
        .removeHeader('X-Removed')
        .setBody({ created: false })
        .setBody({ created: true });

      assert.equal(response.getStatus(), 201);
      assert.equal(response.getHeader('X-Custom'), 'custom');
      assert.deepEqual(response.getBody(), { created: true });
      assert.equal(response.headersAreSent(), false);
      assert.equal(response.isFinished(), false);

      response.end();
      assert.equal(response.isFinished(), true);
      // Ending it again changes nothing
      response.end();
      assert.ok(response.getNativeResponse() instanceof http.ServerResponse);
    },
    async (res) => {
      assert.equal(res.status, 201);
      assert.equal(res.headers.get('X-Custom'), 'custom');
      assert.equal(res.headers.get('X-Removed'), null);
      assert.match(res.headers.get('Content-Type') as string, /^application\/json/);
      assert.deepEqual(await res.json(), { created: true });
    },
  ),
  {
    name: 'sends a string or a buffer as it is, and nothing when no body is set',
    run: (createAdapter) =>
      serve(
        createAdapter,
        [
          [HTTP_METHOD.GET, '/string', (_request, response) => response.setBody('plain text')],
          [HTTP_METHOD.GET, '/buffer', (_request, response) => response.setBody(Buffer.from([1, 2, 3]))],
        ],
        (_request, response) => response.setStatus(204),
        async (url) => {
          assert.equal(await (await fetch(`${url}/string`)).text(), 'plain text');
          assert.deepEqual(
            Buffer.from(await (await fetch(`${url}/buffer`)).arrayBuffer()),
            Buffer.from([1, 2, 3]),
          );
          const empty = await fetch(`${url}/empty`);
          assert.equal(empty.status, 204);
          assert.equal(await empty.text(), '');
        },
      ),
  },
  {
    name: 'answers at once with send(), unless a body is already set',
    run: (createAdapter) =>
      serve(
        createAdapter,
        [
          [
            HTTP_METHOD.GET,
            '/send',
            (_request, response) => {
              assert.equal(response.send({ sent: true }), response);
              assert.equal(response.isFinished(), true);
            },
          ],
        ],
        (_request, response) => {
          response.setBody('set');
          assert.throws(() => response.send('sent'), BodyAlreadySetError);
          assert.equal(response.isFinished(), false);
        },
        async (url) => {
          assert.deepEqual(await (await fetch(`${url}/send`)).json(), { sent: true });
          assert.equal(await (await fetch(`${url}/set`)).text(), 'set');
        },
      ),
  },
  {
    name: 'redirects at once, permanently unless a code is given',
    run: (createAdapter) =>
      serve(
        createAdapter,
        [
          [HTTP_METHOD.GET, '/temporary', (_request, response) => response.redirect('/there', 302)],
        ],
        (_request, response) => {
          assert.equal(response.redirect('/there'), response);
          assert.equal(response.isFinished(), true);
        },
        async (url) => {
          const temporary = await fetch(`${url}/temporary`, { redirect: 'manual' });
          assert.equal(temporary.status, 302);
          assert.equal(temporary.headers.get('Location'), '/there');

          const permanent = await fetch(`${url}/permanent`, { redirect: 'manual' });
          assert.equal(permanent.status, 301);
          assert.equal(permanent.headers.get('Location'), '/there');
        },
      ),
  },
  exchange(
    'sets and clears cookies',
    ['/'],
    (_request, response) => {
      response
        // In milliseconds, where the cookie itself is in seconds
        .setCookie('flavor', 'chocolate', { httpOnly: true, maxAge: 60000 })
        .clearCookie('old', {});
    },
    (res) => {
      const [flavor, old] = res.headers.getSetCookie();

      assert.match(flavor, /^flavor=chocolate(;|$)/);
      assert.match(flavor, /; Max-Age=60(;|$)/i);
      assert.match(flavor, /; HttpOnly(;|$)/i);
      assert.match(old, /^old=;/);
      assert.match(old, /; Expires=Thu, 01 Jan 1970 00:00:00 GMT(;|$)/i);
    },
  ),
];
