/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request as NativeRequest } from 'express';
import { AbstractRequest, Params } from '@alliage/webserver';

export class Request<P = Params, Q = Params, B = any> extends AbstractRequest<P, Q, B> {
  declare protected nativeRequest: NativeRequest;

  constructor(nativeRequest: NativeRequest) {
    super(nativeRequest);
  }

  getBaseUrl() {
    return this.nativeRequest.baseUrl;
  }

  // Where the Express middlewares (body-parser...) put the body they parsed
  getBody(): B {
    return this.nativeRequest.body;
  }

  setBody(body: B) {
    this.nativeRequest.body = body;
    return this;
  }

  getCookies() {
    return this.nativeRequest.cookies;
  }

  isFresh() {
    return this.nativeRequest.fresh;
  }

  getHostName() {
    return this.nativeRequest.hostname;
  }

  getIP() {
    return this.nativeRequest.ip;
  }

  getIPs() {
    return this.nativeRequest.ips;
  }

  getParams() {
    return this.nativeRequest.params as unknown as P;
  }

  getProtocol(): string {
    return this.nativeRequest.protocol;
  }

  getQuery() {
    return this.nativeRequest.query as unknown as Q;
  }

  getSignedCookies() {
    return this.nativeRequest.signedCookies;
  }

  getSubdomains() {
    return this.nativeRequest.subdomains;
  }

  accepts(accept?: string | string[]) {
    return this.nativeRequest.accepts(accept as any) as any;
  }

  acceptsCharsets(accept?: string | string[]) {
    return this.nativeRequest.acceptsCharsets(accept as any) as any;
  }

  acceptsEncodings(accept?: string | string[]) {
    return this.nativeRequest.acceptsEncodings(accept as any) as any;
  }

  acceptsLanguages(accept?: string | string[]) {
    return this.nativeRequest.acceptsLanguages(accept as any) as any;
  }

  // Express reads "Referer" and "Referrer" as the same header
  getHeader(name: string) {
    return this.nativeRequest.header(name);
  }

  is(type: string | string[]) {
    return this.nativeRequest.is(type as any);
  }

  // What the Express middlewares store in the native request (user, session...) is found too
  getExtraPayload<T = any>(name: string) {
    const req: any = this.nativeRequest;
    return (req[name] ?? super.getExtraPayload(name)) as T;
  }

  getNativeRequest(): NativeRequest {
    return this.nativeRequest;
  }
}
