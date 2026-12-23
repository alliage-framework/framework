import { z } from 'zod';

import { Manifest } from '../schemas/manifest.js';

export abstract class AbstractInstallationProcedure<Schema extends z.ZodType = z.ZodType> {
  abstract getName(): string;

  getParamsSchema(): Schema {
    return z.unknown() as unknown as Schema;
  }

  abstract proceed(manifest: Manifest<z.infer<Schema>>, modulePath: string): void | Promise<void>;
}