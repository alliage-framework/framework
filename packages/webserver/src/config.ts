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

export type Config = z.infer<typeof schema>;

declare module '@alliage/di' {
  interface ParameterRegistry {
    [CONFIG_NAME]: Config;
  }
}
