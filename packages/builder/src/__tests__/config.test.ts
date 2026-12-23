import { describe, it, expect } from 'vitest';

import { schema } from '../config';

describe('builder/config', () => {
  it('should accept a valid configuration and keep the task params as they are', () => {
    const config = {
      tasks: [{ name: 'shell', description: 'Say hello', params: { cmd: 'echo hello', any: 1 } }],
    };

    expect(schema.parse(config)).toEqual(config);
  });

  it('should reject missing, mistyped and unknown keys', () => {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ tasks: [{ name: 'shell', description: 'd' }] }).success).toBe(false);
    expect(
      schema.safeParse({ tasks: [{ name: 'shell', description: 'd', params: 'cmd' }] }).success,
    ).toBe(false);
    expect(schema.safeParse({ tasks: [], task: [] }).success).toBe(false);
    expect(
      schema.safeParse({ tasks: [{ name: 'shell', description: 'd', params: {}, param: {} }] })
        .success,
    ).toBe(false);
  });
});
