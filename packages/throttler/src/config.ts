import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'throttler';

export const limitSchema = z.strictObject({
  /**
   * Number of requests allowed in a window
   */
  limit: z.number().int().positive(),
  /**
   * Length of a window, in milliseconds
   */
  ttl: z.number().positive(),
});
export const limitsSchema = z.record(z.string(), limitSchema);

export const schema = z.strictObject({
  /**
   * Name of the storage the requests are counted in
   */
  storage: z.string(),
  /**
   * Whether the responses tell the client where it stands (the `RateLimit-*` headers)
   */
  headers: z.boolean(),
  /**
   * The limits that apply to every route, by name
   */
  throttles: limitsSchema,
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
export type Limit = z.infer<typeof limitSchema>;
export type Limits = Record<string, Limit>;
