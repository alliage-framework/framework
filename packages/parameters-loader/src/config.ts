import { z } from 'zod';

export const CONFIG_NAME = 'parameters';
export const schema = z.looseObject({});

export type Config = z.infer<typeof schema>;

declare module '@alliage/di' {
  interface ParameterRegistry {
    [CONFIG_NAME]: Config;
  }
}
