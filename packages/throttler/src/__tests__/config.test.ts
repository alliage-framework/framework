import { describe, it, expect } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';

describe('throttler/config', () => {
  const valid = {
    storage: 'memory',
    headers: true,
    throttles: { default: { limit: 100, ttl: 60000 }, burst: { limit: 5, ttl: 1000 } },
  };

  it('should be named after its file', () => {
    expect(CONFIG_NAME).toEqual('throttler');
    expect(config.name).toEqual('throttler');
  });

  it('should accept a valid configuration, with or without limits', () => {
    expect(schema.parse(valid)).toEqual(valid);
    expect(schema.parse({ ...valid, throttles: {} })).toEqual({ ...valid, throttles: {} });
  });

  it('should reject missing, mistyped and unknown keys', () => {
    const withLimit = (limit: unknown) => ({ ...valid, throttles: { default: limit } });

    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ ...valid, storage: undefined }).success).toBe(false);
    expect(schema.safeParse({ ...valid, headers: 'yes' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, throttles: [] }).success).toBe(false);
    expect(schema.safeParse({ ...valid, limits: {} }).success).toBe(false);
    expect(schema.safeParse(withLimit({ limit: 100 })).success).toBe(false);
    expect(schema.safeParse(withLimit({ limit: 0, ttl: 1000 })).success).toBe(false);
    expect(schema.safeParse(withLimit({ limit: 1.5, ttl: 1000 })).success).toBe(false);
    expect(schema.safeParse(withLimit({ limit: 1, ttl: 0 })).success).toBe(false);
    expect(schema.safeParse(withLimit({ limit: 1, ttl: 1000, block: 1 })).success).toBe(false);
  });
});
