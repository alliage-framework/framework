import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'builder';
export const schema = z.strictObject({
  tasks: z.array(
    z.strictObject({
      name: z.string(),
      description: z.string(),
      params: z.record(z.string(), z.unknown()),
    }),
  ),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
