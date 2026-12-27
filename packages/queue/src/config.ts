import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'queue';

export const retrySchema = z.strictObject({
  /**
   * How many times a job is given to its processor before it is rejected: 1 for no retry
   */
  attempts: z.number().int().positive().default(3),
  /**
   * How long a failed job waits for its second attempt, in milliseconds
   */
  delay: z.number().nonnegative().default(1000),
  /**
   * What the delay is multiplied by after each of the following attempts
   */
  multiplier: z.number().min(1).default(2),
});

export const queueSchema = z.strictObject({
  /**
   * How many jobs of the queue a worker processes at the same time
   */
  concurrency: z.number().int().positive().default(1),
  retry: retrySchema.default({ attempts: 3, delay: 1000, multiplier: 2 }),
});

export const schema = z.strictObject({
  /**
   * Name of the adapter the jobs go through
   */
  adapter: z.string(),
  /**
   * The queues of the application, by name
   */
  queues: z.record(z.string(), queueSchema),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
export type QueueConfig = z.infer<typeof queueSchema>;
