import path from 'path';
import { promises as fs } from 'fs';

import { parseEnvVariable } from './helpers.js';

export class ConfigCompilationError extends Error {}

/**
 * The JavaScript expression of a parsed configuration: what the file holds, with each
 * environment variable placeholder turned into a call of the reader of its type
 */
function toSource(configFilePath: string, config: unknown, keys: string[] = []): string {
  const indent = '  '.repeat(keys.length);
  const block = (open: string, items: string[], close: string) =>
    items.length
      ? `${open}\n${items.map((item) => `${indent}  ${item},\n`).join('')}${indent}${close}`
      : `${open}${close}`;

  if (typeof config === 'string') {
    const variable = parseEnvVariable(configFilePath, config, keys);
    return variable
      ? `env.${variable.type}(${[variable.name, variable.defaultValue]
          .filter((argument) => argument !== undefined)
          .map((argument) => JSON.stringify(argument))
          .join(', ')})`
      : JSON.stringify(config);
  }
  if (Array.isArray(config)) {
    return block(
      '[',
      config.map((value, index) => toSource(configFilePath, value, [...keys, `[${index}]`])),
      ']',
    );
  }
  if (typeof config === 'object' && config !== null) {
    // Written as an object literal, anything else (a Date, a Map…) would silently lose its content
    if (Object.getPrototypeOf(config) !== Object.prototype) {
      throw new ConfigCompilationError(
        `Can't compile the ${config.constructor?.name ?? 'object'} at '${keys.join(
          '.',
        )}' in '${configFilePath}'`,
      );
    }
    return block(
      '{',
      Object.entries(config).map(
        ([key, value]) =>
          // A literal "__proto__" key would set the prototype instead of a property
          `${key === '__proto__' ? '["__proto__"]' : JSON.stringify(key)}: ${toSource(
            configFilePath,
            value,
            [...keys, key],
          )}`,
      ),
      '}',
    );
  }
  if (['number', 'boolean', 'undefined'].includes(typeof config) || config === null) {
    return String(config);
  }
  throw new ConfigCompilationError(
    `Can't compile the ${typeof config} at '${keys.join('.')}' in '${configFilePath}'`,
  );
}

/**
 * Compiles the configuration files to JavaScript, for the environments that must not pay for
 * reading YAML at startup. It is told by the loader what each YAML file it read holds once
 * parsed, and writes that: a file is compiled as it was loaded, listeners included.
 */
export class ConfigCompiler {
  /** Where the compiled files are written to, and where the loader reads them from */
  outputPath = path.resolve('./dist/config');

  private sources = new Map<string, { filePath: string; config: unknown }>();

  /**
   * Registers what a configuration file holds once parsed, before the environment variables
   * are injected
   */
  add(fileName: string, filePath: string, config: unknown) {
    this.sources.set(fileName, { filePath, config });
  }

  /** The path of the compiled version of a configuration file */
  getFilePath(fileName: string) {
    // ".mjs": an ES module whatever the "type" of the application's package.json
    return `${this.outputPath}/${fileName}.mjs`;
  }

  /**
   * Writes the compiled version of every registered configuration file, and returns their paths
   */
  async compile() {
    return Promise.all(
      [...this.sources].map(async ([fileName, { filePath, config }]) => {
        const compiledFilePath = this.getFilePath(fileName);
        await fs.mkdir(path.dirname(compiledFilePath), { recursive: true });
        await fs.writeFile(
          compiledFilePath,
          `// Compiled by @alliage/config-loader from the YAML file of the same name: build again instead of editing it\nexport default (env) => (${toSource(filePath, config)});\n`,
        );
        return compiledFilePath;
      }),
    );
  }
}
