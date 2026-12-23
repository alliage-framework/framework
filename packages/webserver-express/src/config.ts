import { z } from 'zod';

export const CONFIG_NAME = 'webserver-express';

export const schema = z.looseObject({
  settings: z.record(z.string(), z.unknown()),
});

export type Config = z.infer<typeof schema>;

declare module '@alliage/di' {
  interface ParameterRegistry {
    [CONFIG_NAME]: Config;
  }
}
