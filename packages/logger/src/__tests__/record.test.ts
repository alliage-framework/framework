import { describe, it, expect } from 'vitest';

import { isInScope, LEVELS, THRESHOLDS } from '../record';

describe('logger/record', () => {
  it('should order the levels, with "silent" above all of them', () => {
    const levels = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const;

    expect(Object.keys(LEVELS)).toEqual(levels);
    expect(levels.map((level) => LEVELS[level])).toEqual(
      levels.map((level) => LEVELS[level]).sort((a, b) => a - b),
    );
    expect(THRESHOLDS.silent).toBeGreaterThan(LEVELS.fatal);
  });

  describe('#isInScope', () => {
    it('should cover a scope and what is under it', () => {
      expect(isInScope('rest-api', 'rest-api')).toBe(true);
      expect(isInScope('rest-api.validation', 'rest-api')).toBe(true);
      expect(isInScope('rest-api.validation.body', 'rest-api')).toBe(true);
    });

    it('should not cover what only starts with the same characters, nor what is above', () => {
      expect(isInScope('rest-api-client', 'rest-api')).toBe(false);
      expect(isInScope('rest', 'rest-api')).toBe(false);
      expect(isInScope('rest-api', 'rest-api.validation')).toBe(false);
    });
  });
});
