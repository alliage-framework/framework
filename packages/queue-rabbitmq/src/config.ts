import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'queue-rabbitmq';

export const schema = z.strictObject({
  /**
   * Where the broker is: an AMQP URL (`amqp://user:password@host:5672/vhost`, `amqps://` for TLS)
   */
  url: z.string(),
  /**
   * The socket options of amqplib, given to it as they are: certificates, timeouts...
   */
  socketOptions: z.looseObject({}).optional(),
  /**
   * The recovery options of amqplib, given to it as they are: how the connection is
   * opened again when it is lost
   */
  recovery: z.looseObject({}).optional(),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
