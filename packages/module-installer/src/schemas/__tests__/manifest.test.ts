import { z } from 'zod';
import { describe, it, expect } from 'vitest';

import { MODULE_TYPE, validate } from '../manifest';
import { ManifestValidationError } from '..';

describe('module-installer/schemas/manifest', () => {
  describe('#validate', () => {
    it('should return the object if the format is correct', () => {
      expect(() =>
        validate('test-module', {
          type: MODULE_TYPE.MODULE,
          dependencies: ['other-module'],
        }),
      ).not.toThrow();
    });

    it('should throw an error if the format is incorrect', () => {
      let error;
      try {
        validate(
          'test-module',
          {
            type: 'wrong-value',
            dependencies: ['other-module'],
            installationProcedures: {
              test: 'wrong-value',
            },
          },
          {
            test: z.number(),
          },
        );
      } catch (e) {
        error = e;
      }

      expect(error).toBeInstanceOf(ManifestValidationError);
      expect(error.message).toEqual("Invalid manifest in: 'test-module'");
      expect(error.moduleName).toEqual('test-module');
      expect(error.errors).toEqual([
        expect.objectContaining({ code: 'invalid_value', path: ['type'] }),
        expect.objectContaining({
          code: 'invalid_type',
          expected: 'number',
          path: ['installationProcedures', 'test'],
        }),
      ]);
    });

    it('should accept a manifest using only some of the installation procedures', () => {
      expect(() =>
        validate(
          'test-module',
          { type: MODULE_TYPE.MODULE, dependencies: [], installationProcedures: {} },
          { test: z.number() },
        ),
      ).not.toThrow();
    });

    it('should reject an unknown installation procedure', () => {
      expect(() =>
        validate(
          'test-module',
          { type: MODULE_TYPE.MODULE, dependencies: [], installationProcedures: { unknown: 1 } },
          { test: z.number() },
        ),
      ).toThrow(ManifestValidationError);
    });
  });
}); 