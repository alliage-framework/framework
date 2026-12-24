import { ParameterDefinition } from '@alliage/di';
import { z } from 'zod';

import { EventBinding, on } from '@alliage/lifecycle';

import { ConfigLoadEvent } from './events.js';
import { validate } from './validators/zod.js';

const ENV_VARIABLE_REGEXP = /^\$\((.*)\)$/;
const ENV_VARIABLE_PARAMS_REGEXP = /^([A-Z0-9_]+)(:([a-z]+))?(\?(.*))?$/;

export class EnvVariableSyntaxError extends Error {}
export class WrongEnvVariableTypeError extends Error {}
export class UnprocessableEnvVariableError extends Error {}

const TYPE_PROCESSORS = {
  number: (value: string) => parseFloat(value),
  // A variable that is not set is not `false`: the schema decides whether the value can be missing
  boolean: (value: string) =>
    value === undefined ? undefined : value !== '' && value !== 'false' && value !== '0',
  string: (value: string) => value,
  array: (value: string) => value.split(',').map((subValue: string) => subValue.trim()),
  json: (value: string) => JSON.parse(value),
};

type EnvVariableType = keyof typeof TYPE_PROCESSORS;

export function injectEnvVariables(configFilePath: string, config: unknown, path: string[] = []): unknown {
  if (typeof config === 'string' || config instanceof String) {
    const firstMatch = ENV_VARIABLE_REGEXP.exec(config as string);
    if (firstMatch) {
      const secondMatch = ENV_VARIABLE_PARAMS_REGEXP.exec(firstMatch[1]);
      if (!secondMatch) {
        throw new EnvVariableSyntaxError(
          `Failed to parse env variable at '${path.join('.')}' in '${configFilePath}'`,
        );
      }

      const envVariableName = secondMatch[1];
      const envVariableType = <EnvVariableType>(secondMatch[3] ?? 'string');
      const envVariableDefault = secondMatch[5];

      if (!Object.keys(TYPE_PROCESSORS).includes(envVariableType)) {
        throw new WrongEnvVariableTypeError(
          `Wrong '${envVariableType}' env variable type at '${path.join(
            '.',
          )}' in '${configFilePath}'`,
        );
      }

      try {
        return TYPE_PROCESSORS[envVariableType](process.env[envVariableName] ?? envVariableDefault);
      } catch (e) {
        throw new UnprocessableEnvVariableError(
          `Failed to process env variable at '${path.join('.')}' in '${configFilePath}':\n${
            (e as Error).message
          }`,
        );
      }
    }
  }
  if (Array.isArray(config)) {
    return config.map((value, index) =>
      injectEnvVariables(configFilePath, value, [...path, `[${index}]`]),
    );
  }
  if (typeof config === 'object' && !!config) {
    const configCopy: Record<string, unknown> = { ...config };
    Object.entries(configCopy).forEach(([key, value]) => {
      configCopy[key] = injectEnvVariables(configFilePath, value, [...path, key]);
    });
    return configCopy;
  }

  return config;
}

/**
 * A configuration, declared once: the name of its file (and of the parameter
 * it becomes) and the validator its type comes from.
 */
export interface ConfigDefinition<N extends string = string, T = unknown>
  extends ParameterDefinition<T> {
  readonly kind: 'config';
  readonly name: N;
  /** The Zod schema, which the JSON Schema of the file is generated from. */
  readonly schema: z.ZodType;
  validator(configPath: string, config: unknown): T;
  /** What loads the configuration, for whoever subscribes the definition as a whole. */
  readonly eventHandlers: EventBinding[];
}

/**
 * Declares the configuration `config/<name>.yaml`, validated by a Zod schema.
 * The result is given to `loadConfig()` to load the file, and to `parameter()`
 * or `getParameter()` of `@alliage/di` to read it, typed as the schema's output.
 */
export function defineConfig<const N extends string, S extends z.ZodType>(
  name: N,
  schema: S,
): ConfigDefinition<N, z.output<S>> {
  const validator = validate(schema);
  return {
    kind: 'config',
    name,
    schema,
    validator,
    eventHandlers: [on(ConfigLoadEvent, loadConfig(name, validator))],
  };
}

type Validator = (configPath: string, config: unknown) => unknown;

export function loadConfig(definition: ConfigDefinition): (loadEvent: ConfigLoadEvent) => void;
export function loadConfig(fileName: string, validator: Validator): (loadEvent: ConfigLoadEvent) => void;
export function loadConfig(config: string | ConfigDefinition, validator?: Validator) {
  const definition =
    typeof config === 'string' ? { name: config, validator: validator as Validator } : config;
  return (loadEvent: ConfigLoadEvent) => {
    loadEvent.addConfig({ fileName: definition.name, validator: definition.validator });
  };
}
