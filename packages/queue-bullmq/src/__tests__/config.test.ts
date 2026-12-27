import { describe, it, expect } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';

describe('queue-bullmq/config', () => {
  it('should be named after its file', () => {
    expect(CONFIG_NAME).toEqual('queue-bullmq');
    expect(config.name).toEqual('queue-bullmq');
  });

  it('should keep the options of BullMQ as they are', () => {
    const value = {
      connection: { host: 'redis', port: 6380, tls: {} },
      prefix: 'app',
      defaultJobOptions: { removeOnComplete: { age: 3600 } },
      workerOptions: { limiter: { max: 10, duration: 1000 } },
    };

    expect(schema.parse(value)).toEqual(value);
    expect(schema.parse({ connection: { url: 'redis://localhost' } })).toEqual({
      connection: { url: 'redis://localhost' },
    });
  });

  it('should reject missing, mistyped and unknown keys', () => {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ connection: 'redis://localhost' }).success).toBe(false);
    expect(schema.safeParse({ connection: {}, prefix: 1 }).success).toBe(false);
    expect(schema.safeParse({ connection: {}, defaultJobOptions: [] }).success).toBe(false);
    expect(schema.safeParse({ connection: {}, queueOptions: {} }).success).toBe(false);
  });
});
