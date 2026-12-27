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
    // How long the job takes, in milliseconds
    duration: z.number().default(0),
  }),
});
