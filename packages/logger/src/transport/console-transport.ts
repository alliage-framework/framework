import { z } from 'zod';

import { AbstractLoggerEngine } from '../engine/abstract-engine.js';
import { AbstractLogTransport } from './abstract-transport.js';

export const CONSOLE_TRANSPORT_NAME = 'console';

export const consoleTransportParamsSchema = z.strictObject({
  // The standard output is left to what the application itself prints
  stream: z.enum(['stdout', 'stderr']).default('stderr'),
  format: z.enum(['json', 'pretty']).default('json'),
});

export class ConsoleTransport extends AbstractLogTransport<typeof consoleTransportParamsSchema> {
  constructor(private engine: AbstractLoggerEngine) {
    super();
  }

  getName() {
    return CONSOLE_TRANSPORT_NAME;
  }

  getParamsSchema() {
    return consoleTransportParamsSchema;
  }

  createWriter({ stream, format }: z.output<typeof consoleTransportParamsSchema>) {
    return this.engine.createWriter({ destination: stream, format });
  }
}
