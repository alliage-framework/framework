import { describe, it, expect, afterEach, vi } from 'vitest';
import { Response as NativeResponse } from 'express';

import { Response } from '../response.js';

describe('webserver-express/http/response', () => {
  describe('Response', () => {
    const dummyResponse = {
      attachment: vi.fn(),
      cookie: vi.fn(),
      clearCookie: vi.fn(),
      send: vi.fn(),
      end: vi.fn(),
      redirect: vi.fn(),
      on: vi.fn(),
      writableEnded: false,
    };

    const response = new Response((dummyResponse as unknown) as NativeResponse);
    afterEach(() => {
      vi.resetAllMocks();
    });

    describe('#addAttachement', () => {
      it('should add an attachement to the response', () => {
        response.addAttachment('/path/to/file');

        expect(dummyResponse.attachment).toHaveBeenCalledWith('/path/to/file');
      });
    });

    describe('#setCookie', () => {
      it('should set a cookie', () => {
        response.setCookie('dummy-cookie-key', 'dummy-cookie-value', { secure: true });

        expect(dummyResponse.cookie).toHaveBeenCalledWith(
          'dummy-cookie-key',
          'dummy-cookie-value',
          { secure: true },
        );
      });
    });

    describe('#clearCookie', () => {
      it('should clear a cookie', () => {
        response.clearCookie('dummy-cookie-key', { sameSite: true });

        expect(dummyResponse.clearCookie).toHaveBeenCalledWith('dummy-cookie-key', {
          sameSite: true,
        });
      });
    });

    describe('#redirect', () => {
      it('should allow to redirect', () => {
        response.redirect('/new/path');

        expect(dummyResponse.redirect).toHaveBeenCalledWith(301, '/new/path');
      });

      it('should allow to define a specific code', () => {
        response.redirect('/new/path', 302);

        expect(dummyResponse.redirect).toHaveBeenCalledWith(302, '/new/path');
      });
    });

    describe('#getNativeResponse', () => {
      it('should return the native response', () => {
        expect(response.getNativeResponse()).toBe(dummyResponse);
      });
    });

    describe('#send', () => {
      it('should send the body the way Express does', () => {
        response.send({ data: 'content' });

        expect(dummyResponse.send).toHaveBeenCalledWith({ data: 'content' });
      });
    });

    describe('#end', () => {
      it('should send the body that was set the way Express does, and end the response', () => {
        response.setBody({ data: 'content' });
        response.end();

        expect(dummyResponse.send).toHaveBeenCalledWith({ data: 'content' });
        expect(dummyResponse.end).toHaveBeenCalled();
      });
    });
  });
});
