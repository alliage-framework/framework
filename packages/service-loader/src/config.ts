import { z } from 'zod';

export const CONFIG_NAME = 'services';
export const schema = z.strictObject({
  basePath: z.string(),
  paths: z.array(z.string()),
  exclude: z.array(z.string()).optional(),
});

export type Config = z.infer<typeof schema>;

declare module '@alliage/di' {
  interface ParameterRegistry {
    [CONFIG_NAME]: Config;
  }
}
