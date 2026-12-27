import { describe, it, expect } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';

describe('queue-rabbitmq/config', () => {
  it('should be named after its file', () => {
    expect(CONFIG_NAME).toEqual('queue-rabbitmq');
    expect(config.name).toEqual('queue-rabbitmq');
  });

  it('should keep the options of amqplib as they are', () => {
    const value = {
      url: 'amqps://user:secret@broker:5671/vhost',
      socketOptions: { timeout: 5000, ca: ['certificate'] },
      recovery: { maxDelay: 5000 },
    };

    expect(schema.parse(value)).toEqual(value);
    expect(schema.parse({ url: 'amqp://localhost' })).toEqual({ url: 'amqp://localhost' });
  });

  it('should reject missing, mistyped and unknown keys', () => {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ url: { host: 'localhost' } }).success).toBe(false);
    expect(schema.safeParse({ url: 'amqp://localhost', socketOptions: 1 }).success).toBe(false);
    expect(schema.safeParse({ url: 'amqp://localhost', connection: {} }).success).toBe(false);
  });
});
