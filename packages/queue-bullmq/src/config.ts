import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'queue-bullmq';

// The options below are BullMQ's own: they are given to it as they are, and it is BullMQ
// that says what they may hold
export const schema = z.strictObject({
  /**
   * How to reach Redis: the connection options of BullMQ (`url`, or `host`, `port`,
   * `password`, `tls`...)
   */
  connection: z.looseObject({}),
  /**
   * What the keys of BullMQ start with in Redis: "bull" without it
   */
  prefix: z.string().optional(),
  /**
   * The job options of BullMQ every job is added with, unless it is sent with its own
   */
  defaultJobOptions: z.looseObject({}).optional(),
  /**
   * The worker options of BullMQ every worker is created with
   */
  workerOptions: z.looseObject({}).optional(),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
