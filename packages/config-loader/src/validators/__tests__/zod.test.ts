import { z } from 'zod';
import { describe, it, expect } from 'vitest';

import { validate } from '../zod';
import { ConfigurationSchemaValidationError } from '..';

describe('configuration-loader/validators/zod', () => {
  const validator = validate(
    z.strictObject({
      dummyString: z.string(),
      dummyArray: z.array(z.number()),
      dummyBoolean: z.boolean().default(false),
    }),
  );

  it("should return the parsed version of the configuration if it's valid", () => {
    const config = { dummyString: 'dummy string', dummyArray: [1, 2, 3] };

    const result = validator('/conf/file/path', config);

    expect(result).toEqual({
      dummyString: 'dummy string',
      dummyArray: [1, 2, 3],
      dummyBoolean: false,
    });
    expect(result).not.toBe(config);
  });

  it("should raise an error listing the issues if it's invalid", () => {
    let error;
    try {
      validator('/conf/file/path', {
        dummyString: 42,
        dummyArray: [1, '2', 3],
        unknownKey: true,
      });
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(ConfigurationSchemaValidationError);
    expect(error.message).toEqual("The configuration schema is invalid in '/conf/file/path'");
    expect(error.configPath).toEqual('/conf/file/path');
    expect(error.errors).toEqual([
      expect.objectContaining({ code: 'invalid_type', path: ['dummyString'] }),
      expect.objectContaining({ code: 'invalid_type', path: ['dummyArray', 1] }),
      expect.objectContaining({ code: 'unrecognized_keys', keys: ['unknownKey'] }),
    ]);
  });
});
