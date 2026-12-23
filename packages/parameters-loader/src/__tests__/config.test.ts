import { describe, it, expect } from 'vitest';

import { config, schema } from '../config';

describe('parameters-loader/config', () => {
  it('should accept any object and keep its content', () => {
    const config = { foo: 'bar', nested: { list: [1, 2] } };

    expect(schema.parse(config)).toEqual(config);
  });

  it('should reject anything else', () => {
    expect(schema.safeParse('foo').success).toBe(false);
    expect(schema.safeParse(null).success).toBe(false);
  });

  it('should define the "parameters" configuration with the same validation', () => {
    const content = { foo: 'bar', nested: { list: [1, 2] } };

    expect(config.name).toEqual('parameters');
    expect(config.validator('config/parameters.yaml', content)).toEqual(content);
    expect(() => config.validator('config/parameters.yaml', 'foo')).toThrow();
  });
});
