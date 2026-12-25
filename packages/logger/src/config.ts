import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

import { THRESHOLDS } from './record.js';

export const CONFIG_NAME = 'logger';

const threshold = z.enum(Object.keys(THRESHOLDS) as [keyof typeof THRESHOLDS]);

export const schema = z.strictObject({
  // What is logged at all, whatever the transport
  level: threshold.default('info'),
  // The same for a scope and what is under it: the most specific one wins
  scopes: z.record(z.string(), threshold).default({}),
  // Added to every record
  fields: z.record(z.string(), z.unknown()).default({}),
  // Paths of the fields to hide: "request.headers.authorization", "*.password"
  redact: z.array(z.string()).default([]),
  transports: z
    .array(
      // The other keys of an entry belong to its transport, which validates them
      z.looseObject({
        type: z.string(),
        level: threshold.optional(),
        scopes: z
          .strictObject({
            only: z.array(z.string()).optional(),
            except: z.array(z.string()).optional(),
          })
          .optional(),
      }),
    )
    .default([{ type: 'console' }]),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
