import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'webserver-express';

export const schema = z.looseObject({
  settings: z.record(z.string(), z.unknown()),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
