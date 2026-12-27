import os from 'os';
import path from 'path';
import { promises as fs } from 'fs';
import { pathToFileURL } from 'url';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { ConfigCompiler, ConfigCompilationError } from '../compiler';
import { createEnvVariableReaders, injectEnvVariables } from '../helpers';

describe('configuration-loader/compiler', () => {
  describe('ConfigCompiler', () => {
    let compiler: ConfigCompiler;

    beforeEach(async () => {
      compiler = new ConfigCompiler();
      compiler.outputPath = await fs.mkdtemp(path.join(os.tmpdir(), 'alliage-config-compiler-'));
    });

    afterEach(async () => {
      await fs.rm(compiler.outputPath, { recursive: true });
    });

    const evaluate = async (filePath: string) =>
      (await import(pathToFileURL(filePath).href)).default(createEnvVariableReaders(filePath));

    it('should write to "dist/config" by default', () => {
      expect(new ConfigCompiler().outputPath).toEqual(path.resolve('dist/config'));
    });

    describe('#getFilePath', () => {
      it('should return the path of an ES module in the output path', () => {
        expect(compiler.getFilePath('webserver')).toEqual(`${compiler.outputPath}/webserver.mjs`);
      });
    });

    describe('#compile', () => {
      it('should write a JavaScript file where the placeholders are calls of the readers', async () => {
        compiler.add('webserver', '/config/webserver.yaml', {
          host: '$(COMPILER_HOST)',
          port: '$(COMPILER_PORT:number?8080)',
          tags: ['$(COMPILER_TAGS:array?)', 'static', []],
          nested: { enabled: true, ratio: 0.5, nothing: null, empty: {} },
        });

        expect(await compiler.compile()).toEqual([`${compiler.outputPath}/webserver.mjs`]);
        expect(await fs.readFile(`${compiler.outputPath}/webserver.mjs`, 'utf8')).toEqual(
          `// Compiled by @alliage/config-loader from the YAML file of the same name: build again instead of editing it
export default (env) => ({
  "host": env.string("COMPILER_HOST"),
  "port": env.number("COMPILER_PORT", "8080"),
  "tags": [
    env.array("COMPILER_TAGS", ""),
    "static",
    [],
  ],
  "nested": {
    "enabled": true,
    "ratio": 0.5,
    "nothing": null,
    "empty": {},
  },
});
`,
        );
      });

      it('should write files that evaluate to what the YAML file would have been loaded as', async () => {
        // Parsed by "yaml", "__proto__" is a property like another
        const config = {
          string: 'it\'s "quoted"\n\u2028and $(NOT_A_PLACEHOLDER) inside',
          unset: '$(COMPILER_UNSET)',
          number: '$(COMPILER_NUMBER:number)',
          boolean: '$(COMPILER_UNSET:boolean?false)',
          json: '$(COMPILER_UNSET:json?{"a": [1, "$(B)"]})',
          list: [1, -0.5, Infinity, NaN, undefined, null, false],
          ...JSON.parse('{ "__proto__": { "polluted": "$(COMPILER_NUMBER)" } }'),
        };
        compiler.add('app', '/config/app.yaml', config);
        const [filePath] = await compiler.compile();

        // The environment is read when the file is evaluated, not when it is compiled
        process.env.COMPILER_NUMBER = '42';
        const compiled = await evaluate(filePath);

        expect(compiled).toEqual(injectEnvVariables('/config/app.yaml', config));
        expect(compiled.number).toEqual(42);
        expect(Object.keys(compiled)).toContain('__proto__');
        expect(Object.getPrototypeOf(compiled)).toBe(Object.prototype);
      });

      it('should compile every registered file, the last version of each, and create their directories', async () => {
        compiler.add('first', '/config/first.yaml', { version: 1 });
        compiler.add('first', '/config/first.yaml', { version: 2 });
        compiler.add('nested/second', '/config/nested/second.yaml', null);
        compiler.outputPath = `${compiler.outputPath}/not/created/yet`;

        const [first, second] = await compiler.compile();

        expect(second).toEqual(`${compiler.outputPath}/nested/second.mjs`);
        expect(await evaluate(first)).toEqual({ version: 2 });
        expect(await evaluate(second)).toBeNull();
      });

      it('should refuse what cannot be written as a literal', async () => {
        compiler.add('app', '/config/app.yaml', { list: [{ date: new Date(0) }] });
        await expect(compiler.compile()).rejects.toEqual(
          new ConfigCompilationError("Can't compile the Date at 'list.[0].date' in '/config/app.yaml'"),
        );

        compiler.add('app', '/config/app.yaml', { bare: Object.create(null) });
        await expect(compiler.compile()).rejects.toEqual(
          new ConfigCompilationError("Can't compile the object at 'bare' in '/config/app.yaml'"),
        );

        compiler.add('app', '/config/app.yaml', { callback: () => {} });
        await expect(compiler.compile()).rejects.toEqual(
          new ConfigCompilationError("Can't compile the function at 'callback' in '/config/app.yaml'"),
        );
      });
    });
  });
});
