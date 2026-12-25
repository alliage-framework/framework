import { z } from 'zod';
import { AbstractLogTransport, LogRecord } from '@alliage/logger';
import { Service } from '@alliage/service-loader';

const paramsSchema = z.strictObject({ prefix: z.string() });

/**
 * A transport of the application: listed in config/logger.yaml under its name
 */
@Service('plain_transport')
export default class PlainTransport extends AbstractLogTransport<typeof paramsSchema> {
  getName() {
    return 'plain';
  }

  getParamsSchema() {
    return paramsSchema;
  }

  createWriter({ prefix }: z.output<typeof paramsSchema>) {
    return {
      write: ({ level, scope, message }: LogRecord) => {
        process.stdout.write(`${prefix} ${level} ${scope} ${message}\n`);
      },
    };
  }
}
