import { z } from 'zod';

import { ConfigurationSchemaValidationError } from './index.js';

export function validate<Schema extends z.ZodType>(schema: Schema) {
  return function validator(configPath: string, config: unknown): z.output<Schema> {
    const result = schema.safeParse(config);
    if (!result.success) {
      throw new ConfigurationSchemaValidationError(configPath, result.error.issues);
    }
    return result.data;
  };
}
