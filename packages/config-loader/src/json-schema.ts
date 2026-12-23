import path from 'path';
import { promises as fs } from 'fs';
import { pathToFileURL } from 'url';
import { z } from 'zod';

import type { ConfigDefinition } from './helpers.js';

type JSONSchema = { [key: string]: unknown };

// What `injectEnvVariables()` replaces before the configuration is validated
const ENV_VARIABLE = {
  type: 'string',
  pattern: '^\\$\\(.*\\)$',
  description: 'Environment variable: $(NAME), $(NAME:type) or $(NAME:type?default)',
};

const ENV_VARIABLE_REF = { $ref: '#/definitions/envVariable' };

function isObject(value: unknown): value is JSONSchema {
  return typeof value === 'object' && value !== null;
}

/**
 * Lets every value of a configuration be an environment variable placeholder:
 * the file is written before the variables are injected, the schema describes
 * what comes after.
 */
function acceptEnvVariables(schema: unknown, isValue = false): unknown {
  if (Array.isArray(schema)) {
    return schema.map((item) => acceptEnvVariables(item, isValue));
  }
  if (!isObject(schema)) {
    return schema;
  }
  const result: JSONSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'properties' || key === 'definitions') {
      result[key] = Object.fromEntries(
        Object.entries(value as JSONSchema).map(([name, subSchema]) => [
          name,
          acceptEnvVariables(subSchema, key === 'properties'),
        ]),
      );
    } else if (key === 'items' || key === 'additionalProperties') {
      result[key] = acceptEnvVariables(value, true);
    } else if (key === 'anyOf' || key === 'oneOf' || key === 'allOf') {
      result[key] = acceptEnvVariables(value);
    } else {
      result[key] = value;
    }
  }
  // A schema that takes anything, or any string, already takes a placeholder
  const keys = Object.keys(result);
  const takesAnyString = keys.length === 0 || (keys.length === 1 && result.type === 'string');
  return isValue && !takesAnyString ? { anyOf: [result, ENV_VARIABLE_REF] } : result;
}

/**
 * The JSON Schema (draft-07) of a configuration **file**, for the editors:
 * what the Zod schema takes as input, where any value can also be an
 * environment variable placeholder.
 */
export function toJSONSchema(schema: z.ZodType) {
  const jsonSchema = acceptEnvVariables(
    z.toJSONSchema(schema, { target: 'draft-7', io: 'input', unrepresentable: 'any' }),
  ) as JSONSchema;
  return { ...jsonSchema, definitions: { ...(jsonSchema.definitions as object), envVariable: ENV_VARIABLE } };
}

function isConfigDefinition(value: unknown): value is ConfigDefinition {
  return isObject(value) && value.kind === 'config' && value.schema instanceof z.ZodType;
}

/**
 * Writes `dist/schemas/<name>.json` for every configuration definition the
 * built package exports from its entry point, and returns the written paths.
 */
export async function writeConfigSchemas(packagePath: string) {
  const { main } = JSON.parse(await fs.readFile(path.join(packagePath, 'package.json'), 'utf8'));
  const entryPoint = path.resolve(packagePath, main);
  const exported: object = await import(pathToFileURL(entryPoint).href);
  const outputPath = path.join(path.dirname(entryPoint), 'schemas');

  return Promise.all(
    Object.values(exported)
      .filter(isConfigDefinition)
      .map(async ({ name, schema }) => {
        const filePath = path.join(outputPath, `${name}.json`);
        await fs.mkdir(outputPath, { recursive: true });
        await fs.writeFile(filePath, `${JSON.stringify(toJSONSchema(schema), null, 2)}\n`);
        return filePath;
      }),
  );
}
