import { describe, it, expect } from 'vitest';

import { schema } from '../config';

describe('webserver-express/config', () => {
  it('should accept any settings and keep the keys it does not know', () => {
    const config = { settings: { 'x-powered-by': false, etag: 'strong' }, custom: 'value' };

    expect(schema.parse(config)).toEqual(config);
  });

  it('should reject a configuration without valid settings', () => {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ settings: 'x-powered-by' }).success).toBe(false);
  });
});
