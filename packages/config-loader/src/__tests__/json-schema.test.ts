import path from 'path';
import { promises as fs } from 'fs';
import { z } from 'zod';
import { describe, it, expect, afterAll } from 'vitest';

import { toJSONSchema, writeConfigSchemas } from '..';

const envVariable = { $ref: '#/definitions/envVariable' };
const definitions = {
  envVariable: {
    type: 'string',
    pattern: '^\\$\\(.*\\)$',
    description: 'Environment variable: $(NAME), $(NAME:type) or $(NAME:type?default)',
  },
};

describe('configuration-loader/json-schema', () => {
  describe('#toJSONSchema', () => {
    it('should describe the file, where any value can be an environment variable', () => {
      expect(
        toJSONSchema(
          z.strictObject({
            host: z.string(),
            port: z.number().default(8080),
            mode: z.enum(['a', 'b']).optional(),
            tags: z.array(z.number()),
            target: z.union([z.strictObject({ secured: z.literal(true) }), z.string()]),
            anything: z.unknown(),
            computed: z.string().transform((value) => value.length),
          }),
        ),
      ).toEqual({
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: {
          // A plain string already takes a placeholder
          host: { type: 'string' },
          port: { anyOf: [{ type: 'number', default: 8080 }, envVariable] },
          mode: { anyOf: [{ type: 'string', enum: ['a', 'b'] }, envVariable] },
          tags: {
            anyOf: [{ type: 'array', items: { anyOf: [{ type: 'number' }, envVariable] } }, envVariable],
          },
          target: {
            anyOf: [
              {
                anyOf: [
                  {
                    type: 'object',
                    properties: {
                      secured: { anyOf: [{ type: 'boolean', const: true }, envVariable] },
                    },
                    required: ['secured'],
                    additionalProperties: false,
                  },
                  { type: 'string' },
                ],
              },
              envVariable,
            ],
          },
          anything: {},
          // The file holds what the schema takes, not what it returns
          computed: { type: 'string' },
        },
        // What has a default can be left out of the file
        required: ['host', 'tags', 'target', 'anything', 'computed'],
        additionalProperties: false,
        definitions,
      });
    });

    it('should keep the definitions of a recursive schema', () => {
      const node = z.strictObject({
        size: z.number(),
        get children() {
          return z.array(node);
        },
      });

      expect(toJSONSchema(z.looseObject({ root: node }))).toEqual({
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: { root: { anyOf: [{ $ref: '#/definitions/__schema0' }, envVariable] } },
        required: ['root'],
        additionalProperties: {},
        definitions: {
          ...definitions,
          __schema0: {
            type: 'object',
            properties: {
              size: { anyOf: [{ type: 'number' }, envVariable] },
              children: {
                anyOf: [
                  {
                    type: 'array',
                    items: { anyOf: [{ $ref: '#/definitions/__schema0' }, envVariable] },
                  },
                  envVariable,
                ],
              },
            },
            required: ['size', 'children'],
            additionalProperties: false,
          },
        },
      });
    });
  });

  describe('#writeConfigSchemas', () => {
    const packagePath = path.join(import.meta.dirname, 'fixtures/dummy-package');

    afterAll(() => fs.rm(path.join(packagePath, 'src/schemas'), { recursive: true }));

    it('should write the schema of every configuration the package exports', async () => {
      const files = await writeConfigSchemas(packagePath);

      expect(files).toEqual([
        path.join(packagePath, 'src/schemas/dummy.json'),
        path.join(packagePath, 'src/schemas/other.json'),
      ]);
      expect(JSON.parse(await fs.readFile(files[0], 'utf8'))).toEqual({
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: { port: { anyOf: [{ type: 'number' }, envVariable] } },
        required: ['port'],
        additionalProperties: false,
        definitions,
      });
    });
  });
});
