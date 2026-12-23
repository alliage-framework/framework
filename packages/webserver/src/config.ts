import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'webserver';

export const schema = z
  .looseObject({
    host: z.string().optional(),
    port: z.number(),
  })
  .and(
    z.union([
      z.looseObject({
        isSecured: z.literal(true),
        certificate: z.string(),
        privateKey: z.string(),
      }),
      z.looseObject({
        isSecured: z.literal(false).optional(),
      }),
    ]),
  );

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
