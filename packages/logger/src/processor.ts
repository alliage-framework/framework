import { LogRecord } from './record.js';

/**
 * A service extending this class sees every record before it is written: it
 * returns the record to write (the same or another one), or `null` to drop it
 */
export abstract class AbstractLogProcessor {
  abstract process(record: LogRecord): LogRecord | null;
}
