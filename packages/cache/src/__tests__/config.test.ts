import { describe, it, expect } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';

describe('cache/config', () => {
  it('should be named after its file', () => {
    expect(CONFIG_NAME).toEqual('cache');
    expect(config.name).toEqual('cache');
  });

  it('should accept a configuration with or without a default TTL', () => {
    const withoutTtl = { store: 'memory', memory: { maxEntries: 1000 } };
    const withTtl = { store: 'redis', ttl: 60000, memory: { maxEntries: 10 } };

    expect(schema.parse(withoutTtl)).toEqual(withoutTtl);
    expect(schema.parse(withTtl)).toEqual(withTtl);
  });

  it('should reject missing, mistyped and unknown keys', () => {
    const valid = { store: 'memory', memory: { maxEntries: 10 } };

    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ store: 'memory' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, store: 1 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, ttl: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, ttl: '1m' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, memory: { maxEntries: 0 } }).success).toBe(false);
    expect(schema.safeParse({ ...valid, memory: { maxEntries: 1.5 } }).success).toBe(false);
    expect(schema.safeParse({ ...valid, memory: { maxEntries: 10, max: 1 } }).success).toBe(false);
    expect(schema.safeParse({ ...valid, stores: [] }).success).toBe(false);
  });
});
