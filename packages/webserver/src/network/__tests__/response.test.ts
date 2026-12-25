import { describe, it, expect, vi, beforeEach } from 'vitest';

import { BodyAlreadySetError } from '../response.js';

import { Response, createExchange, socket } from './fixtures.js';

describe('webserver/network/response', () => {
  describe('BodyAlreadySetError', () => {
    it('should have the correct default message', () => {
      const error = new BodyAlreadySetError();

      expect(error.message).toEqual("Can't send data when the body has been set.");
    });
  });

  describe('AbstractResponse', () => {
    let nativeResponse: ReturnType<typeof createExchange>['nativeResponse'];
    let response: Response;
    beforeEach(() => {
      ({ nativeResponse, response } = createExchange());
    });

    it('should set and read the status on the native response', () => {
      expect(response.getStatus()).toEqual(200);
      expect(response.setStatus(201)).toBe(response);
      expect(nativeResponse.statusCode).toEqual(201);

      // Whoever sets it: a native middleware as well
      nativeResponse.statusCode = 404;
      expect(response.getStatus()).toEqual(404);
    });

    it('should set, append, read and remove the headers on the native response', () => {
      expect(response.setHeader('X-Test', 'a').append('X-Test', 'b').removeHeader('X-Other')).toBe(
        response,
      );
      expect(nativeResponse.setHeader).toHaveBeenCalledWith('X-Test', 'a');
      expect(nativeResponse.appendHeader).toHaveBeenCalledWith('X-Test', 'b');
      expect(nativeResponse.removeHeader).toHaveBeenCalledWith('X-Other');
      expect(response.getHeader('X-Test')).toEqual('value');
      expect(response.headersAreSent()).toBe(false);
    });

    describe('#end', () => {
      it('should send the body that was set, then end the response', () => {
        expect(response.setBody({ name: 'foo' })).toBe(response);
        expect(response.getBody()).toEqual({ name: 'foo' });
        expect(response.isFinished()).toBe(false);

        response.end();

        expect(response.sent).toEqual([{ name: 'foo' }]);
        expect(nativeResponse.end).toHaveBeenCalledTimes(1);
        expect(response.isFinished()).toBe(true);
      });

      it.each([[''], [0], [false], [null]])('should send a body that is %j', (body) => {
        response.setBody(body).end();

        expect(response.sent).toEqual([body]);
      });

      it('should send no body when none was set', () => {
        response.end();

        expect(response.sent).toEqual([]);
        expect(nativeResponse.end).toHaveBeenCalledTimes(1);
      });

      it('should do nothing on a response that is already finished', () => {
        response.setBody('foo').end();
        response.end();

        expect(response.sent).toEqual(['foo']);
        expect(nativeResponse.end).toHaveBeenCalledTimes(1);
      });
    });

    describe('#send', () => {
      it('should send the body at once', () => {
        expect(response.send('foo')).toBe(response);
        expect(response.sent).toEqual(['foo']);
      });

      it('should refuse to send a body when another one was set', () => {
        response.setBody('');

        expect(() => response.send('foo')).toThrow(BodyAlreadySetError);
        expect(response.sent).toEqual([]);
      });
    });

    it('should be closed once the native response is', () => {
      const onClose = vi.fn();
      const onFinish = vi.fn();
      expect(response.onClose(onClose).onFinish(onFinish)).toBe(response);
      expect(response.isClosed()).toBe(false);

      nativeResponse.emit('finish');
      nativeResponse.emit('close');

      expect(response.isClosed()).toBe(true);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onFinish).toHaveBeenCalledTimes(1);
    });

    it('should give access to the native response', () => {
      expect(response.addTrailers({ checksum: 'abc' }).writeHeaders(202, { a: 'b' }).flushHeaders()).toBe(
        response,
      );
      expect(nativeResponse.addTrailers).toHaveBeenCalledWith({ checksum: 'abc' });
      expect(nativeResponse.writeHead).toHaveBeenCalledWith(202, { a: 'b' });
      expect(nativeResponse.flushHeaders).toHaveBeenCalledTimes(1);
      expect(response.getConnection()).toBe(socket);
      expect(response.getWritableStream()).toBe(nativeResponse);
      expect(response.getNativeResponse()).toBe(nativeResponse);
    });
  });
});
