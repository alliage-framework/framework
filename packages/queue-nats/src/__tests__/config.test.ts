import { describe, it, expect } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';

describe('queue-nats/config', () => {
  const valid = { servers: 'nats://localhost:4222', stream: 'JOBS', subjectPrefix: 'jobs' };

  it('should be named after its file', () => {
    expect(CONFIG_NAME).toEqual('queue-nats');
    expect(config.name).toEqual('queue-nats');
  });

  it('should wait thirty seconds for a job in progress by default', () => {
    expect(schema.parse(valid)).toEqual({ ...valid, ackWait: 30000 });
  });

  it('should keep the options of the NATS client as they are', () => {
    const value = { ...valid, ackWait: 5000, connectionOptions: { token: 'secret', tls: {} } };

    expect(schema.parse(value)).toEqual(value);
  });

  it('should reject missing, mistyped and unknown keys', () => {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ ...valid, servers: ['nats://localhost'] }).success).toBe(false);
    expect(schema.safeParse({ ...valid, stream: undefined }).success).toBe(false);
    expect(schema.safeParse({ ...valid, subjectPrefix: 1 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, ackWait: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, url: 'nats://localhost' }).success).toBe(false);
  });
});
