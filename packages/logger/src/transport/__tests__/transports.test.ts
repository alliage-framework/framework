import { describe, it, expect, vi } from 'vitest';

import { AbstractLoggerEngine } from '../../engine/abstract-engine';
import {
  AbstractLogTransport,
  ConsoleTransport,
  FileTransport,
  TransportParamsValidationError,
  UnknownTransportError,
} from '..';

describe('logger/transport', () => {
  const writer = { write: vi.fn() };
  class DummyEngine extends AbstractLoggerEngine {
    createWriter = vi.fn(() => writer);
  }
  const engine = new DummyEngine();

  describe('ConsoleTransport', () => {
    const transport = new ConsoleTransport(engine);

    it('should be a transport named "console"', () => {
      expect(transport).toBeInstanceOf(AbstractLogTransport);
      expect(transport.getName()).toEqual('console');
    });

    it('should write JSON on the standard error by default', () => {
      const schema = transport.getParamsSchema();

      expect(schema.parse({})).toEqual({ stream: 'stderr', format: 'json' });
      expect(schema.parse({ stream: 'stdout', format: 'pretty' })).toEqual({
        stream: 'stdout',
        format: 'pretty',
      });
      expect(schema.safeParse({ stream: 'file' }).success).toBe(false);
      expect(schema.safeParse({ format: 'xml' }).success).toBe(false);
      expect(schema.safeParse({ path: 'app.log' }).success).toBe(false);
    });

    it('should let the engine write on the stream', () => {
      expect(transport.createWriter({ stream: 'stdout', format: 'pretty' })).toBe(writer);
      expect(engine.createWriter).toHaveBeenLastCalledWith({
        destination: 'stdout',
        format: 'pretty',
      });
    });
  });

  describe('FileTransport', () => {
    const transport = new FileTransport(engine);

    it('should be a transport named "file"', () => {
      expect(transport).toBeInstanceOf(AbstractLogTransport);
      expect(transport.getName()).toEqual('file');
    });

    it('should require a path and write JSON by default', () => {
      const schema = transport.getParamsSchema();

      expect(schema.parse({ path: 'var/app.log' })).toEqual({
        path: 'var/app.log',
        format: 'json',
      });
      expect(schema.safeParse({}).success).toBe(false);
      expect(schema.safeParse({ path: '' }).success).toBe(false);
      expect(schema.safeParse({ path: 'app.log', stream: 'stdout' }).success).toBe(false);
    });

    it('should let the engine write in the file', () => {
      expect(transport.createWriter({ path: 'var/app.log', format: 'json' })).toBe(writer);
      expect(engine.createWriter).toHaveBeenLastCalledWith({
        destination: { path: 'var/app.log' },
        format: 'json',
      });
    });
  });

  describe('UnknownTransportError', () => {
    it('should name the transport and the available ones', () => {
      expect(new UnknownTransportError('loki', ['console', 'file']).message).toEqual(
        'Unknown log transport "loki". Available transports: ["console", "file"]',
      );
    });
  });

  describe('TransportParamsValidationError', () => {
    it('should carry the name of the transport and the errors', () => {
      const error = new TransportParamsValidationError('file', [{ path: ['path'] }]);

      expect(error.message).toEqual('Invalid params for the "file" log transport');
      expect(error.transportName).toEqual('file');
      expect(error.errors).toEqual([{ path: ['path'] }]);
    });
  });
});
