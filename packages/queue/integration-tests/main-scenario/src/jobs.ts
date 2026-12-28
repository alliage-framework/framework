import { defineJob } from '@alliage/queue';
import { z } from 'zod';

/**
 * Declared once: what sends a welcome email and what processes it are both typed from it
 */
export const welcome = defineJob({
  queue: 'emails',
  name: 'welcome',
  data: z.object({
    to: z.string(),
    // How many attempts fail before one succeeds
    failures: z.number().default(0),
    invalid: z.boolean().optional(),
  }),
});

/**
 * A job of another queue, which the listener of the scenario acts on
 */
export const report = defineJob({
  queue: 'reports',
  name: 'build',
  data: z.object({
    title: z.string(),
    // Added to every report by a listener, before it is sent
    requestedBy: z.string().optional(),
    // How long the job takes, in milliseconds
    duration: z.number().default(0),
    // How many attempts the provider refuses before it accepts one
    rateLimited: z.number().default(0),
  }),
});
