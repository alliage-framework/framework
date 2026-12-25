import { pino } from 'pino';
import { prettyFactory } from 'pino-pretty';

import { LogFields, LogRecord } from '../../record.js';
import { AbstractLoggerEngine, WriterOptions } from '../abstract-engine.js';

const serializeErrors = (fields: LogFields) =>
  Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      value instanceof Error ? pino.stdSerializers.errWithCause(value) : value,
    ]),
  );

// A field cannot take the place of what describes the record itself
const toLine = ({ time, scope, fields }: LogRecord) => {
  const own = { time: new Date(time).toISOString(), scope };
  return Object.assign({ ...own }, fields, own, { level: undefined, message: undefined });
};

export class PinoEngine extends AbstractLoggerEngine {
  createWriter({ destination, format }: WriterOptions) {
    // Written synchronously: nothing is lost when the process exits right after logging
    const stream = pino.destination({
      ...(typeof destination === 'string'
        ? { fd: destination === 'stdout' ? 1 : 2 }
        : { dest: destination.path, mkdir: true }),
      sync: true,
    });

    if (format === 'pretty') {
      const prettify = prettyFactory({
        // Colors are for a terminal, and follow NO_COLOR and FORCE_COLOR there
        colorize:
          typeof destination === 'string' &&
          (process[destination] as Partial<NodeJS.WriteStream>).hasColors?.() === true,
        messageKey: 'message',
        messageFormat: '({scope}) {message}',
        ignore: 'scope',
        translateTime: 'SYS:HH:MM:ss.l',
        singleLine: true,
      });
      return {
        write: (record: LogRecord) => {
          stream.write(
            prettify({
              ...serializeErrors(toLine(record)),
              level: record.level,
              message: record.message,
            }),
          );
        },
      };
    }

    const logger = pino(
      {
        level: 'trace',
        base: null,
        timestamp: false,
        messageKey: 'message',
        formatters: { level: (label) => ({ level: label }), log: serializeErrors },
      },
      stream,
    );
    return {
      write: (record: LogRecord) => logger[record.level](toLine(record), record.message),
    };
  }
}
