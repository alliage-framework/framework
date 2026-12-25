import { EventEmitter } from 'events';
import { IncomingMessage, ServerResponse } from 'http';
import { Socket } from 'net';

import { vi } from 'vitest';

import { AbstractRequest } from '../request.js';
import { AbstractResponse } from '../response.js';

// What an adapter has to implement
export class Request extends AbstractRequest {
  fresh = true;

  protocol = 'http';

  getBaseUrl = () => '';

  getCookies = () => ({});

  isFresh = () => this.fresh;

  getHostName = () => 'localhost';

  getIP = () => undefined;

  getIPs = () => [];

  getParams = () => ({});

  getProtocol = () => this.protocol;

  getQuery = () => ({});

  getSignedCookies = () => ({});

  getSubdomains = () => [];

  accepts = () => [] as any;

  acceptsCharsets = () => [] as any;

  acceptsEncodings = () => [] as any;

  acceptsLanguages = () => [] as any;

  is = () => false as const;
}

export class Response extends AbstractResponse<unknown> {
  sent: unknown[] = [];

  addAttachment = () => this;

  setCookie = () => this;

  clearCookie = () => this;

  redirect = () => this;

  protected sendBody(body: unknown) {
    this.sent.push(body);
  }
}

export const socket = new Socket();

export function createNativeRequest() {
  return {
    method: 'POST',
    url: '/items/42?search=foo',
    headers: { 'x-test': 'test', 'x-requested-with': 'XMLHttpRequest' } as Record<string, string>,
    aborted: false,
    complete: true,
    destroy: vi.fn(),
    httpVersion: '1.1',
    socket,
    trailers: { checksum: 'abc' },
    on: vi.fn(),
  };
}

export function createNativeResponse() {
  const nativeResponse = Object.assign(new EventEmitter(), {
    headersSent: false,
    statusCode: 200,
    writableEnded: false,
    writableFinished: false,
    socket,
    appendHeader: vi.fn(),
    getHeader: vi.fn().mockReturnValue('value'),
    setHeader: vi.fn(),
    removeHeader: vi.fn(),
    addTrailers: vi.fn(),
    writeHead: vi.fn(),
    flushHeaders: vi.fn(),
    end: vi.fn(() => {
      nativeResponse.headersSent = true;
      nativeResponse.writableEnded = true;
      nativeResponse.writableFinished = true;
    }),
  });
  return nativeResponse;
}

export function createExchange() {
  const nativeRequest = createNativeRequest();
  const nativeResponse = createNativeResponse();
  return {
    nativeRequest,
    nativeResponse,
    request: new Request(nativeRequest as unknown as IncomingMessage),
    response: new Response(nativeResponse as unknown as ServerResponse),
  };
}
