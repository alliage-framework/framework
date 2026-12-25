import { z } from 'zod';

import { AbstractLoggerEngine } from '../engine/abstract-engine.js';
import { AbstractLogTransport } from './abstract-transport.js';

export const FILE_TRANSPORT_NAME = 'file';

export const fileTransportParamsSchema = z.strictObject({
  path: z.string().min(1),
  format: z.enum(['json', 'pretty']).default('json'),
});

export class FileTransport extends AbstractLogTransport<typeof fileTransportParamsSchema> {
  constructor(private engine: AbstractLoggerEngine) {
    super();
  }

  getName() {
    return FILE_TRANSPORT_NAME;
  }

  getParamsSchema() {
    return fileTransportParamsSchema;
  }

  createWriter({ path, format }: z.output<typeof fileTransportParamsSchema>) {
    return this.engine.createWriter({ destination: { path }, format });
  }
}
