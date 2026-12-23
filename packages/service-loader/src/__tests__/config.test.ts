import { describe, it, expect } from 'vitest';

import { schema } from '../config';

describe('service-loader/config', () => {
  it('should accept a valid configuration', () => {
    const config = { basePath: 'dist', paths: ['services/**/*'], exclude: ['**/__tests__/**'] };

    expect(schema.parse(config)).toEqual(config);
    expect(schema.safeParse({ basePath: 'dist', paths: [] }).success).toBe(true);
  });

  it('should reject missing, mistyped and unknown keys', () => {
    expect(schema.safeParse({ basePath: 'dist' }).success).toBe(false);
    expect(schema.safeParse({ basePath: 'dist', paths: 'services' }).success).toBe(false);
    expect(schema.safeParse({ basePath: 'dist', paths: [], excludes: [] }).success).toBe(false);
  });
});
