import type { LoggerFactory } from './logger-factory.js';
import { LogFields, LogLevel } from './record.js';

/**
 * Logs under one scope. The message says what happened, in words that do not
 * change from one call to the other; what varies goes in the fields.
 */
export class Logger {
  constructor(
    private factory: LoggerFactory,
    private scope: string,
    private fields?: LogFields,
  ) {}

  getScope() {
    return this.scope;
  }

  isLevelEnabled(level: LogLevel) {
    return this.factory.isLevelEnabled(level, this.scope);
  }

  /** A logger of the same scope whose records all carry `fields` */
  child(fields: LogFields) {
    return new Logger(this.factory, this.scope, { ...this.fields, ...fields });
  }

  trace(message: string, fields?: LogFields) {
    this.factory.log('trace', this.scope, message, this.fields, fields);
  }

  debug(message: string, fields?: LogFields) {
    this.factory.log('debug', this.scope, message, this.fields, fields);
  }

  info(message: string, fields?: LogFields) {
    this.factory.log('info', this.scope, message, this.fields, fields);
  }

  warn(message: string, fields?: LogFields) {
    this.factory.log('warn', this.scope, message, this.fields, fields);
  }

  error(message: string, fields?: LogFields) {
    this.factory.log('error', this.scope, message, this.fields, fields);
  }

  fatal(message: string, fields?: LogFields) {
    this.factory.log('fatal', this.scope, message, this.fields, fields);
  }
}
