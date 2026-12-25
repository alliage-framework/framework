import { IncomingMessage } from 'http';

import { describe, it, expect } from 'vitest';

import { HTTP_METHOD } from '../http.js';

import { Request, createExchange, socket } from './fixtures.js';

describe('webserver/network/request', () => {
  describe('AbstractRequest', () => {
    const { nativeRequest, request } = createExchange();

    it('should keep the body it is given', () => {
      expect(request.getBody()).toBeUndefined();
      expect(request.setBody({ name: 'foo' })).toBe(request);
      expect(request.getBody()).toEqual({ name: 'foo' });
    });

    it('should read the method, the URL and the path from the native request', () => {
      expect(request.getMethod()).toEqual(HTTP_METHOD.POST);
      expect(request.getOriginalUrl()).toEqual('/items/42?search=foo');
      expect(request.getPath()).toEqual('/items/42');
    });

    it('should read the headers whatever the case of their name', () => {
      expect(request.getHeader('X-Test')).toEqual('test');
      expect(request.getHeader('x-unknown')).toBeUndefined();
      expect(request.getHeaders()).toBe(nativeRequest.headers);
    });

    it('should be secure when the protocol is HTTPS', () => {
      expect(request.isSecure()).toBe(false);
      request.protocol = 'https';
      expect(request.isSecure()).toBe(true);
    });

    it('should be stale when it is not fresh', () => {
      expect(request.isStale()).toBe(false);
      request.fresh = false;
      expect(request.isStale()).toBe(true);
    });

    it('should recognize a XMLHttpRequest from its header', () => {
      expect(request.isXHR()).toBe(true);
      expect(new Request({ headers: {} } as IncomingMessage).isXHR()).toBe(false);
    });

    it('should give access to the state of the native request', () => {
      expect(request.isAborted()).toBe(false);
      expect(request.isComplete()).toBe(true);
      expect(request.getHttpVersion()).toEqual('1.1');
      expect(request.getSocket()).toBe(socket);
      expect(request.getTrailers()).toEqual({ checksum: 'abc' });
      expect(request.getReadableStream()).toBe(nativeRequest);
      expect(request.getNativeRequest()).toBe(nativeRequest);
    });

    it('should destroy the native request', () => {
      const error = new Error();

      expect(request.destroy(error)).toBe(request);
      expect(nativeRequest.destroy).toHaveBeenCalledWith(error);
    });

    it('should listen to the "close" and "aborted" events of the native request', () => {
      const onClose = () => undefined;
      const onAborted = () => undefined;

      expect(request.onClose(onClose).onAborted(onAborted)).toBe(request);
      expect(nativeRequest.on).toHaveBeenCalledWith('close', onClose);
      expect(nativeRequest.on).toHaveBeenCalledWith('aborted', onAborted);
    });

    it('should keep the extra payload it is given', () => {
      expect(request.getExtraPayload('user')).toBeUndefined();
      expect(request.setExtraPayload('user', 'foo')).toBe(request);
      expect(request.getExtraPayload('user')).toEqual('foo');
    });
  });
});
