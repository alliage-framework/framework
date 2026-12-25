import { Duplex, Readable } from 'stream';
import { IncomingHttpHeaders, IncomingMessage } from 'http';

import { HTTP_METHOD, Params } from './http.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * What `http.IncomingMessage` settles by itself is implemented here; an adapter implements
 * what depends on its engine: parameters, query, proxies, cookies, content negotiation
 */
export abstract class AbstractRequest<P = Params, Q = Params, B = any> {
  private body?: B;

  private extraPayload: Record<string, unknown> = {};

  constructor(protected nativeRequest: IncomingMessage) {}

  abstract getBaseUrl(): string;

  /**
   * Undefined until a middleware has parsed the body and set it
   */
  getBody(): B {
    return this.body as B;
  }

  setBody(body: B) {
    this.body = body;
    return this;
  }

  abstract getCookies(): { [key: string]: string };

  abstract isFresh(): boolean;

  abstract getHostName(): string;

  abstract getIP(): string | undefined;

  abstract getIPs(): string[];

  getMethod() {
    return this.nativeRequest.method as HTTP_METHOD;
  }

  getOriginalUrl() {
    return this.nativeRequest.url as string;
  }

  abstract getParams(): P;

  getPath() {
    return this.getOriginalUrl().split('?')[0];
  }

  abstract getProtocol(): string;

  abstract getQuery(): Q;

  isSecure() {
    return this.getProtocol() === 'https';
  }

  abstract getSignedCookies(): Params;

  isStale() {
    return !this.isFresh();
  }

  abstract getSubdomains(): string[];

  isXHR() {
    return this.getHeader('X-Requested-With')?.toLowerCase() === 'xmlhttprequest';
  }

  abstract accepts(accept: string | string[]): false | string;

  abstract accepts(): string[];

  abstract acceptsCharsets(accept: string | string[]): false | string;

  abstract acceptsCharsets(): string[];

  abstract acceptsEncodings(accept: string | string[]): false | string;

  abstract acceptsEncodings(): string[];

  abstract acceptsLanguages(accept: string | string[]): false | string;

  abstract acceptsLanguages(): string[];

  getHeader(name: string) {
    return this.nativeRequest.headers[name.toLowerCase()] as string | undefined;
  }

  getHeaders(): IncomingHttpHeaders {
    return this.nativeRequest.headers;
  }

  abstract is(type: string | string[]): string | false | null;

  isAborted() {
    return this.nativeRequest.aborted;
  }

  isComplete() {
    return this.nativeRequest.complete;
  }

  destroy(error?: Error) {
    this.nativeRequest.destroy(error);
    return this;
  }

  getHttpVersion() {
    return this.nativeRequest.httpVersion;
  }

  getSocket(): Duplex {
    return this.nativeRequest.socket;
  }

  getTrailers() {
    return this.nativeRequest.trailers;
  }

  onClose(callback: () => any) {
    this.nativeRequest.on('close', callback);
    return this;
  }

  onAborted(callback: () => any) {
    this.nativeRequest.on('aborted', callback);
    return this;
  }

  getReadableStream(): Readable {
    return this.nativeRequest;
  }

  getExtraPayload<T = any>(name: string) {
    return this.extraPayload[name] as T;
  }

  setExtraPayload<T>(name: string, value: T) {
    this.extraPayload[name] = value;
    return this;
  }

  getNativeRequest() {
    return this.nativeRequest;
  }
}
