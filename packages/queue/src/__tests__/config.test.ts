import { describe, it, expect } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';

describe('queue/config', () => {
  it('should be named after its file', () => {
    expect(CONFIG_NAME).toEqual('queue');
    expect(config.name).toEqual('queue');
  });

  it('should accept a complete configuration as it is', () => {
    const value = {
      adapter: 'bullmq',
      queues: { emails: { concurrency: 5, retry: { attempts: 1, delay: 0, multiplier: 1 } } },
    };

    expect(schema.parse(value)).toEqual(value);
  });

  it('should give a queue the settings it leaves out', () => {
    expect(
      schema.parse({
        adapter: 'memory',
        queues: { bare: {}, partial: { concurrency: 2, retry: { attempts: 5 } } },
      }),
    ).toEqual({
      adapter: 'memory',
      queues: {
        bare: { concurrency: 1, retry: { attempts: 3, delay: 1000, multiplier: 2 } },
        partial: { concurrency: 2, retry: { attempts: 5, delay: 1000, multiplier: 2 } },
      },
    });
  });

  it('should reject missing, mistyped and unknown keys', () => {
    const withQueue = (queue: unknown) => ({ adapter: 'memory', queues: { emails: queue } });

    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ adapter: 'memory' }).success).toBe(false);
    expect(schema.safeParse({ adapter: 1, queues: {} }).success).toBe(false);
    expect(schema.safeParse({ adapter: 'memory', queues: {}, queue: {} }).success).toBe(false);
    expect(schema.safeParse(withQueue({ concurrency: 0 })).success).toBe(false);
    expect(schema.safeParse(withQueue({ concurrency: 1.5 })).success).toBe(false);
    expect(schema.safeParse(withQueue({ workers: 2 })).success).toBe(false);
    expect(schema.safeParse(withQueue({ retry: { attempts: 0 } })).success).toBe(false);
    expect(schema.safeParse(withQueue({ retry: { delay: -1 } })).success).toBe(false);
    expect(schema.safeParse(withQueue({ retry: { multiplier: 0.5 } })).success).toBe(false);
    expect(schema.safeParse(withQueue({ retry: { backoff: 2 } })).success).toBe(false);
  });
});
