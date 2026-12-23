import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'services';
export const schema = z.strictObject({
  basePath: z.string(),
  paths: z.array(z.string()),
  exclude: z.array(z.string()).optional(),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
