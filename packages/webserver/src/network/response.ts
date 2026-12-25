 
import { Writable, Duplex } from 'stream';
import { ServerResponse } from 'http';

import { ParamsValue } from './http.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface CookieOptions {
  domain?: string;
  encode?: (value: string) => string;
  expires?: Date;
  httpOnly?: boolean;
  maxAge?: number;
  path?: string;
  secure?: boolean;
  signed?: boolean;
  sameSite?: boolean | string;
}

export class BodyAlreadySetError extends Error {
  constructor() {
    super("Can't send data when the body has been set.");
  }
}

/**
 * What `http.ServerResponse` settles by itself is implemented here; an adapter implements
 * what depends on its engine: how a body is sent, redirections, cookies, attachments
 */
export abstract class AbstractResponse<B = string | Buffer | object> {
  private closed = false;

  private body?: B;

  constructor(protected nativeResponse: ServerResponse) {
    nativeResponse.on('close', () => {
      this.closed = true;
    });
  }

  headersAreSent() {
    return this.nativeResponse.headersSent;
  }

  append(field: string, value: string | string[]) {
    this.nativeResponse.appendHeader(field, value);
    return this;
  }

  abstract addAttachment(filename?: string): this;

  /**
   * `maxAge` is in milliseconds
   */
  abstract setCookie(name: string, value: ParamsValue, options: CookieOptions): this;

  abstract clearCookie(name: string, options: CookieOptions): this;

  /**
   * Sends the body set with `setBody`, if any, and ends the response. Does nothing on a
   * response that is already finished
   */
  end() {
    if (!this.isFinished()) {
      if (this.body !== undefined) {
        this.sendBody(this.body);
      }
      this.nativeResponse.end();
    }
  }

  getHeader(name: string) {
    return this.nativeResponse.getHeader(name);
  }

  setHeader(name: string, value: string) {
    this.nativeResponse.setHeader(name, value);
    return this;
  }

  removeHeader(name: string) {
    this.nativeResponse.removeHeader(name);
    return this;
  }

  /**
   * Answers at once with a redirection to the URL; permanent (301) unless a code is given
   */
  abstract redirect(url: string, code?: number): this;

  /**
   * Sends the body at once and ends the response, unless a body was set with `setBody`:
   * that one is sent when the response ends
   */
  send(body: string | Buffer | object) {
    if (this.body !== undefined) {
      throw new BodyAlreadySetError();
    }
    this.sendBody(body);
    return this;
  }

  /**
   * Keeps the body to send when the response ends, so that it can still be read and replaced
   */
  setBody(body: B) {
    this.body = body;
    return this;
  }

  getBody() {
    return this.body;
  }

  setStatus(status: number) {
    this.nativeResponse.statusCode = status;
    return this;
  }

  getStatus() {
    return this.nativeResponse.statusCode;
  }

  onClose(callback: () => any) {
    this.nativeResponse.on('close', callback);
    return this;
  }

  onFinish(callback: () => any) {
    this.nativeResponse.on('finish', callback);
    return this;
  }

  isFinished() {
    return this.nativeResponse.writableEnded;
  }

  isClosed() {
    return this.closed;
  }

  getWritableStream(): Writable {
    return this.nativeResponse;
  }

  addTrailers(headers: { [name: string]: string }) {
    this.nativeResponse.addTrailers(headers);
    return this;
  }

  getConnection(): Duplex | null {
    return this.nativeResponse.socket;
  }

  writeHeaders(code: number, headers: { [name: string]: string }) {
    this.nativeResponse.writeHead(code, headers);
    return this;
  }

  flushHeaders() {
    this.nativeResponse.flushHeaders();
    return this;
  }

  getNativeResponse() {
    return this.nativeResponse;
  }

  /**
   * Sends a body the way the engine does (serialization, content type) and ends the response
   */
  protected abstract sendBody(body: unknown): void;
}
