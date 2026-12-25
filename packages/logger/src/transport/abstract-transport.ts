import { z } from 'zod';

import { LogWriter } from '../record.js';

/**
 * A service extending this class can be listed in the `transports` of
 * `config/logger.yaml` under its name. What the entry holds besides `type`,
 * `level` and `scopes` is validated by the schema and given to `createWriter`.
 */
export abstract class AbstractLogTransport<Schema extends z.ZodType = z.ZodType> {
  abstract getName(): string;

  abstract getParamsSchema(): Schema;

  abstract createWriter(params: z.output<Schema>): LogWriter;
}

export class UnknownTransportError extends Error {
  constructor(transportName: string, availableTransports: string[]) {
    super(
      `Unknown log transport "${transportName}". Available transports: ["${availableTransports.join('", "')}"]`,
    );
  }
}

export class TransportParamsValidationError extends Error {
  public errors: object[];

  public transportName: string;

  constructor(transportName: string, errors: object[]) {
    super(`Invalid params for the "${transportName}" log transport`);
    this.errors = errors;
    this.transportName = transportName;
  }
}
