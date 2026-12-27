import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'cache';
export const schema = z.strictObject({
  /**
   * Name of the store the entries are kept in
   */
  store: z.string(),
  /**
   * How long an entry is kept when `set` is not given a TTL, in milliseconds. Without it,
   * such an entry does not expire
   */
  ttl: z.number().positive().optional(),
  memory: z.strictObject({
    /**
     * Number of entries above which the memory store forgets the least recently used one
     */
    maxEntries: z.number().int().positive(),
  }),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
