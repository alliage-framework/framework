import { z } from 'zod';

import { ManifestValidationError } from './index.js';

export enum MODULE_TYPE {
  COMPOUND = 'compound',
  MODULE = 'module',
}

export const schema = z.strictObject({
  type: z.enum(MODULE_TYPE),
  dependencies: z.array(z.string()),
  environments: z.array(z.string()).optional(),
});

export type Manifest<T = { [key: string]: unknown }> = z.infer<typeof schema> & {
  installationProcedures: T;
};

export function validate(
  moduleName: string,
  manifest: object,
  installationProceduresSchema: Record<string, z.ZodType> = {},
) {
  const result = schema
    .extend({
      installationProcedures: z.strictObject(installationProceduresSchema).partial().optional(),
    })
    .safeParse(manifest);
  if (!result.success) {
    throw new ManifestValidationError(moduleName, result.error.issues);
  }
}
