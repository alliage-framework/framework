import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'queue-nats';

export const schema = z.strictObject({
  /**
   * Where the servers are: a URL (`nats://host:4222`), or several separated by commas
   */
  servers: z.string(),
  /**
   * Name of the JetStream stream the jobs are kept in. It is created when it does not exist
   */
  stream: z.string(),
  /**
   * What the subject of a queue starts with: the jobs of the queue "emails" are published
   * on "<prefix>.emails"
   */
  subjectPrefix: z.string(),
  /**
   * How long the server waits for a job in progress before it delivers it again to another
   * worker, in milliseconds. The adapter tells it regularly that the job is still in progress
   */
  ackWait: z.number().int().positive().default(30000),
  /**
   * The connection options of the NATS client, given to it as they are: credentials, TLS...
   */
  connectionOptions: z.looseObject({}).optional(),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
