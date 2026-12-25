/* eslint-disable max-classes-per-file */
import { AssertionError } from 'assert';
import { IncomingMessage, RequestListener } from 'http';

import { describe, it, expect } from 'vitest';
import {
  AbstractAdapter,
  AbstractRequest,
  AbstractResponse,
  RequestListenerParameters,
} from '@alliage/webserver';

import { adapterConformanceCases } from '../adapter-conformance.js';

// An adapter without any engine: what the contract asks for can be done with Node.js alone
class NodeRequest extends AbstractRequest {
  constructor(
    nativeRequest: IncomingMessage,
    private params: Record<string, string> = {},
  ) {
    super(nativeRequest);
  }

  getParams = () => this.params;

  getQuery() {
    const query: Record<string, string | string[]> = {};
    new URLSearchParams(this.getOriginalUrl().split('?')[1]).forEach((_value, key, all) => {
      const values = all.getAll(key);
      query[key] = values.length > 1 ? values : values[0];
    });
    return query;
  }

  getProtocol = () => 'http';

  getHostName = () => (this.getHeader('Host') as string).split(':')[0];

  getBaseUrl = () => '';

  getCookies = () => ({});

  isFresh = () => false;

  getIP = () => undefined;

  getIPs = () => [];

  getSignedCookies = () => ({});

  getSubdomains = () => [];

  accepts = () => [] as any;

  acceptsCharsets = () => [] as any;

  acceptsEncodings = () => [] as any;

  acceptsLanguages = () => [] as any;

  is = () => false as const;
}

class NodeResponse extends AbstractResponse {
  addAttachment = () => this;

  setCookie(name: string, value: unknown, { httpOnly, maxAge }: { httpOnly?: boolean; maxAge?: number }) {
    return this.append(
      'Set-Cookie',
      [`${name}=${value}`, `Max-Age=${(maxAge as number) / 1000}`, httpOnly && 'HttpOnly']
        .filter(Boolean)
        .join('; '),
    );
  }

  clearCookie(name: string) {
    return this.append('Set-Cookie', `${name}=; Expires=${new Date(0).toUTCString()}`);
  }

  redirect(url: string, code = 301) {
    this.setStatus(code).setHeader('Location', url);
    this.nativeResponse.end();
    return this;
  }

  protected sendBody(body: unknown) {
    if (typeof body === 'string' || Buffer.isBuffer(body)) {
      this.nativeResponse.end(body);
    } else {
      this.setHeader('Content-Type', 'application/json');
      this.nativeResponse.end(JSON.stringify(body));
    }
  }
}

class NodeAdapter extends AbstractAdapter {
  getName = () => 'node';

  // Only the first of the routes matching a request gets it
  protected select = <T>(matching: T[]) => matching.slice(0, 1);

  protected decode = decodeURIComponent;

  createRequestListener({ routes, fallback }: RequestListenerParameters): RequestListener {
    const compiled = routes.map((route) => ({
      ...route,
      pattern: new RegExp(`^${route.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
    }));

    return (req, res) => {
      const path = (req.url as string).split('?')[0];
      const selected = this.select(
        compiled.filter(({ method, pattern }) => method === req.method && pattern.test(path)),
      );
      selected.forEach(({ pattern, handle }) => {
        const params = Object.entries(pattern.exec(path)?.groups ?? {}).map(([name, value]) => [
          name,
          this.decode(value),
        ]);
        handle(new NodeRequest(req, Object.fromEntries(params)), new NodeResponse(res));
      });
      if (selected.length === 0) {
        fallback(new NodeRequest(req), new NodeResponse(res));
      }
    };
  }
}

// What an adapter can get wrong, and the case that tells
const mistakes: Array<[mistake: string, caseName: string, createAdapter: () => AbstractAdapter]> = [
  [
    'runs every route matching the request',
    'gives a request to the first route',
    () =>
      new (class extends NodeAdapter {
        select = <T>(matching: T[]) => matching;
      })(),
  ],
  [
    'answers by itself the requests that match no route',
    'gives the requests no route matches to the fallback',
    () =>
      new (class extends NodeAdapter {
        createRequestListener(parameters: RequestListenerParameters) {
          return super.createRequestListener({
            ...parameters,
            fallback: async (_request, response) => response.setStatus(404).end(),
          });
        }
      })(),
  ],
  [
    'does not decode the parameters',
    'puts the ":name" parameters',
    () =>
      new (class extends NodeAdapter {
        decode = (value: string) => value;
      })(),
  ],
];

describe('webserver-sandbox/adapter-conformance', () => {
  describe('adapterConformanceCases', () => {
    it.each(adapterConformanceCases)('should pass with an adapter that $name', async ({ run }) => {
      await run(() => new NodeAdapter());
    });

    it.each(mistakes)(
      'should fail with an adapter that %s',
      async (_mistake, caseName, createAdapter) => {
        const { run } = adapterConformanceCases.find(({ name }) => name.startsWith(caseName))!;

        await expect(run(createAdapter)).rejects.toBeInstanceOf(AssertionError);
      },
    );
  });
});
