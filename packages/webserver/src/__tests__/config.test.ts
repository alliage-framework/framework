import { describe, it, expect } from 'vitest';

import { schema } from '../config';

describe('webserver/config', () => {
  it('should accept a non secured configuration', () => {
    const config = { port: 8080, host: 'localhost', isSecured: false };

    expect(schema.parse(config)).toEqual(config);
    expect(schema.parse({ port: 8080 })).toEqual({ port: 8080 });
  });

  it('should accept a secured configuration', () => {
    const config = { port: 8080, isSecured: true, privateKey: 'key', certificate: 'cert' };

    expect(schema.parse(config)).toEqual(config);
  });

  it('should keep the keys it does not know', () => {
    expect(schema.parse({ port: 8080, custom: 'value' })).toEqual({ port: 8080, custom: 'value' });
  });

  it('should reject an invalid configuration', () => {
    expect(schema.safeParse({ host: 'localhost' }).success).toBe(false);
    expect(schema.safeParse({ port: '8080' }).success).toBe(false);
    expect(schema.safeParse({ port: 8080, isSecured: true }).success).toBe(false);
    expect(schema.safeParse({ port: 8080, isSecured: 'no' }).success).toBe(false);
  });
});
