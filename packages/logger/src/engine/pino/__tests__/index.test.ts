import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { AbstractLoggerEngine } from '../../abstract-engine';
import { PinoEngine } from '..';

const TIME = Date.UTC(2026, 0, 2, 3, 4, 5, 678);
// eslint-disable-next-line no-control-regex
const COLORS = /\u001b\[\d+m/;

describe('logger/engine/pino', () => {
  const engine = new PinoEngine();
  let directory: string;
  let file: string;
  const record = (fields = {}) => ({
    time: TIME,
    level: 'info' as const,
    scope: 'app.orders',
    message: 'Order placed',
    fields,
  });
  const read = () => fs.readFileSync(file, 'utf8');
  const lines = () =>
    read()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'alliage-logger-'));
    file = path.join(directory, 'nested', 'app.log');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(directory, { recursive: true });
  });

  it('should be a logger engine', () => {
    expect(engine).toBeInstanceOf(AbstractLoggerEngine);
  });

  describe('json', () => {
    it('should write one JSON object per line, as soon as it is logged', () => {
      const writer = engine.createWriter({ destination: { path: file }, format: 'json' });

      writer.write(record({ orderId: 1, user: { name: 'ada' } }));
      writer.write({ ...record(), level: 'fatal', message: 'Out of stock' });

      // The file is created with its directory, and read back without waiting
      expect(read().endsWith('\n')).toBe(true);
      expect(lines()).toEqual([
        {
          level: 'info',
          time: '2026-01-02T03:04:05.678Z',
          scope: 'app.orders',
          orderId: 1,
          user: { name: 'ada' },
          message: 'Order placed',
        },
        {
          level: 'fatal',
          time: '2026-01-02T03:04:05.678Z',
          scope: 'app.orders',
          message: 'Out of stock',
        },
      ]);
      expect(Object.keys(lines()[0])).toEqual([
        'level',
        'time',
        'scope',
        'orderId',
        'user',
        'message',
      ]);
    });

    it.each(['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const)(
      'should write the "%s" level by its name',
      (level) => {
        engine
          .createWriter({ destination: { path: file }, format: 'json' })
          .write({ ...record(), level });

        expect(lines()).toEqual([expect.objectContaining({ level })]);
      },
    );

    it('should write an error with its type, message, stack, properties and cause', () => {
      const cause = new TypeError('Card declined');
      const error = Object.assign(new Error('Payment failed', { cause }), { code: 'E_PAYMENT' });

      engine
        .createWriter({ destination: { path: file }, format: 'json' })
        .write(record({ error, other: 'value' }));

      expect(lines()[0]).toEqual(
        expect.objectContaining({
          other: 'value',
          error: {
            type: 'Error',
            message: 'Payment failed',
            stack: expect.stringContaining('Error: Payment failed'),
            code: 'E_PAYMENT',
            cause: {
              type: 'TypeError',
              message: 'Card declined',
              stack: expect.stringContaining('TypeError: Card declined'),
            },
          },
        }),
      );
    });

    it('should not let a field take the place of what describes the record', () => {
      engine
        .createWriter({ destination: { path: file }, format: 'json' })
        .write(record({ level: 'fake', time: 'fake', scope: 'fake', message: 'fake', orderId: 1 }));

      expect(read().match(/"(level|time|scope|message)"/g)).toHaveLength(4);
      expect(lines()).toEqual([
        {
          level: 'info',
          time: '2026-01-02T03:04:05.678Z',
          scope: 'app.orders',
          orderId: 1,
          message: 'Order placed',
        },
      ]);
    });

    it('should write what cannot be converted to JSON as it is', () => {
      const circular: Record<string, unknown> = { name: 'loop' };
      circular.self = circular;

      engine
        .createWriter({ destination: { path: file }, format: 'json' })
        .write(record({ circular, missing: undefined }));

      expect(lines()[0]).toEqual({
        level: 'info',
        time: '2026-01-02T03:04:05.678Z',
        scope: 'app.orders',
        circular: { name: 'loop', self: '[Circular]' },
        message: 'Order placed',
      });
    });
  });

  describe('pretty', () => {
    it('should write a line a person can read, without colors in a file', () => {
      const writer = engine.createWriter({ destination: { path: file }, format: 'pretty' });

      writer.write(record({ orderId: 1, user: { name: 'ada' } }));
      writer.write({ ...record(), level: 'warn', message: 'Out of stock' });

      expect(read().split('\n')).toEqual([
        expect.stringMatching(
          /^\[\d\d:\d\d:05\.678\] INFO: \(app\.orders\) Order placed \{"orderId":1,"user":\{"name":"ada"\}\}$/,
        ),
        expect.stringMatching(/^\[\d\d:\d\d:05\.678\] WARN: \(app\.orders\) Out of stock$/),
        '',
      ]);
      expect(read()).not.toMatch(COLORS);
    });

    it('should write an error under the line, with its stack', () => {
      const error = Object.assign(new Error('Payment failed'), { code: 'E_PAYMENT' });

      engine.createWriter({ destination: { path: file }, format: 'pretty' }).write(
        record({
          error,
          orderId: 1,
          level: 'fake',
          message: 'fake',
          scope: 'fake',
          time: 'fake',
        }),
      );

      expect(read()).toMatch(
        /^\[\d\d:\d\d:05\.678\] INFO: \(app\.orders\) Order placed \{"orderId":1\}\n/,
      );
      expect(read()).toContain('"type": "Error"');
      expect(read()).toContain('Error: Payment failed\n');
      expect(read()).toContain('"code": "E_PAYMENT"');
      expect(read()).not.toContain('fake');
    });
  });

  describe('standard streams', () => {
    const written: Record<number, string> = {};
    const hasColors = (stream: 'stdout' | 'stderr', value?: boolean) => {
      (process[stream] as any).hasColors = value === undefined ? undefined : () => value;
    };
    const original = { stdout: process.stdout.hasColors, stderr: process.stderr.hasColors };

    beforeEach(() => {
      written[1] = '';
      written[2] = '';
      vi.spyOn(fs, 'writeSync').mockImplementation((fd: number, data: any) => {
        written[fd] += data;
        return Buffer.byteLength(data);
      });
    });

    afterEach(() => {
      process.stdout.hasColors = original.stdout;
      process.stderr.hasColors = original.stderr;
    });

    it('should write on the standard output or on the standard error', () => {
      engine
        .createWriter({ destination: 'stdout', format: 'json' })
        .write(record({ to: 'stdout' }));
      engine
        .createWriter({ destination: 'stderr', format: 'json' })
        .write(record({ to: 'stderr' }));

      expect(JSON.parse(written[1])).toEqual(expect.objectContaining({ to: 'stdout' }));
      expect(JSON.parse(written[2])).toEqual(expect.objectContaining({ to: 'stderr' }));
    });

    it('should only use colors on a terminal that has them', () => {
      hasColors('stdout', true);
      hasColors('stderr', false);
      engine.createWriter({ destination: 'stdout', format: 'pretty' }).write(record());
      engine.createWriter({ destination: 'stderr', format: 'pretty' }).write(record());

      expect(written[1]).toMatch(COLORS);
      expect(written[1]).toContain('Order placed');
      expect(written[2]).not.toMatch(COLORS);
      expect(written[2]).toContain('INFO: (app.orders) Order placed');
    });

    it('should not use colors on a stream that is not a terminal', () => {
      hasColors('stderr', undefined);
      engine.createWriter({ destination: 'stderr', format: 'pretty' }).write(record());

      expect(written[2]).not.toMatch(COLORS);
      expect(written[2]).toContain('INFO: (app.orders) Order placed');
    });
  });
});
