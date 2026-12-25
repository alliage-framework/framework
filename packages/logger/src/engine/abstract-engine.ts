import { LogWriter } from '../record.js';

export type LogFormat = 'json' | 'pretty';

export interface WriterOptions {
  /** A standard stream of the process, or a file */
  destination: 'stdout' | 'stderr' | { path: string };
  format: LogFormat;
}

/**
 * What turns records into lines and writes them. The built-in transports only
 * know this class, so that the library behind it can be replaced.
 */
export abstract class AbstractLoggerEngine {
  abstract createWriter(options: WriterOptions): LogWriter;
}
