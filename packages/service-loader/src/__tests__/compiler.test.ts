import os from 'os';
import path from 'path';
import { promises as fs } from 'fs';
import { pathToFileURL } from 'url';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { ServiceCompiler, ServiceCompilationError, findServiceFiles } from '../compiler';

describe('service-loader/compiler', () => {
  let basePath: string;

  // The directory an application loads its services from, once built
  beforeEach(async () => {
    basePath = await fs.mkdtemp(path.join(os.tmpdir(), 'alliage-service-compiler-'));
    await fs.mkdir(`${basePath}/services/__tests__`, { recursive: true });
    await fs.mkdir(`${basePath}/processes`);
    await fs.writeFile(`${basePath}/services/beta.mjs`, 'export default "beta";\n');
    await fs.writeFile(`${basePath}/services/alpha.mjs`, 'export default "alpha";\n');
    await fs.writeFile(`${basePath}/services/__tests__/alpha.test.mjs`, 'throw new Error();\n');
    await fs.writeFile(`${basePath}/processes/it's "main".mjs`, 'export const main = true;\n');
    await fs.writeFile(`${basePath}/other.mjs`, 'throw new Error();\n');
  });

  afterEach(async () => {
    await fs.rm(basePath, { recursive: true });
  });

  describe('#findServiceFiles', () => {
    it('should return the files of the directory the patterns match, without the excluded ones', async () => {
      const files = await findServiceFiles(basePath, ['services/**/*', 'processes/*'], ['**/__tests__/**']);

      expect(files.sort()).toEqual([
        `${basePath}/processes/it's "main".mjs`,
        `${basePath}/services/alpha.mjs`,
        `${basePath}/services/beta.mjs`,
      ]);
    });
  });

  describe('ServiceCompiler', () => {
    let compiler: ServiceCompiler;

    beforeEach(() => {
      compiler = new ServiceCompiler();
      compiler.paths = ['services/**/*', 'processes/*'];
      compiler.exclude = ['**/__tests__/**'];
    });

    describe('#getFilePath', () => {
      it('should return the path of an ES module in the directory of the services', () => {
        expect(compiler.getFilePath(basePath)).toEqual(`${basePath}/alliage-services.mjs`);
        expect(compiler.getFilePath('dist')).toEqual(path.resolve('dist/alliage-services.mjs'));
      });
    });

    describe('#compile', () => {
      it('should write a JavaScript file importing the files the patterns match', async () => {
        expect(await compiler.compile(basePath)).toEqual(`${basePath}/alliage-services.mjs`);

        expect(await fs.readFile(`${basePath}/alliage-services.mjs`, 'utf8')).toEqual(
          `// Compiled by @alliage/service-loader from the files "config/services.yaml" matches: build again instead of editing it
import * as file0 from "./processes/it's \\"main\\".mjs";
import * as file1 from "./services/alpha.mjs";
import * as file2 from "./services/beta.mjs";

export default [
  ["processes/it's \\"main\\".mjs", file0],
  ["services/alpha.mjs", file1],
  ["services/beta.mjs", file2],
];
`,
        );
      });

      it('should write a file giving each file with what it exports', async () => {
        const { default: files } = await import(pathToFileURL(await compiler.compile(basePath)).href);

        expect(files).toEqual([
          [`processes/it's "main".mjs`, expect.objectContaining({ main: true })],
          ['services/alpha.mjs', expect.objectContaining({ default: 'alpha' })],
          ['services/beta.mjs', expect.objectContaining({ default: 'beta' })],
        ]);
      });

      it('should not list the compiled file itself when the patterns match it', async () => {
        compiler.paths = ['*', 'services/*'];
        compiler.exclude = ['other.mjs'];

        await compiler.compile(basePath);
        const { default: files } = await import(pathToFileURL(await compiler.compile(basePath)).href);

        expect(files.map(([file]: [string]) => file)).toEqual(['services/alpha.mjs', 'services/beta.mjs']);
      });

      it('should refuse to compile a directory where nothing matches', async () => {
        await expect(compiler.compile(`${basePath}/missing`)).rejects.toEqual(
          new ServiceCompilationError(
            `No file to compile in '${basePath}/missing': the services must be there before their list is compiled`,
          ),
        );
        await expect(fs.access(`${basePath}/missing`)).rejects.toThrow();
      });
    });
  });
});
