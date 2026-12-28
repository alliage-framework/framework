import path from 'path';
import { promises as fs } from 'fs';

const COMPILED_FILE_NAME = 'alliage-services.mjs';

export class ServiceCompilationError extends Error {}

/**
 * The files of a directory the patterns match, as absolute paths
 */
export async function findServiceFiles(
  basePath: string,
  paths: readonly string[],
  exclude: readonly string[],
) {
  // Imported here: reading the compiled list must not cost the load of glob
  const { glob } = await import('glob');
  const files = await Promise.all(
    paths.map((pattern) =>
      glob(pattern, {
        cwd: path.resolve(basePath),
        absolute: true,
        nodir: true,
        // The compiled list and the generated types sit in the directory they describe
        ignore: [...exclude, 'alliage-services.*'],
      }),
    ),
  );
  return files.flat();
}

/**
 * Compiles the list of the files holding the services to a JavaScript file importing them, for
 * the environments that must not pay for searching the directory at startup. The loader tells
 * it the patterns it searched with, listeners included.
 */
export class ServiceCompiler {
  /** What the loader searched for, and what it left out */
  paths: readonly string[] = [];

  exclude: readonly string[] = [];

  /** The path of the compiled list of the services of a directory, which is where it is read from */
  getFilePath(basePath: string) {
    // ".mjs": an ES module whatever the "type" of the application's package.json
    return path.resolve(basePath, COMPILED_FILE_NAME);
  }

  /**
   * Writes the list of the files the patterns match in a directory — the one the application
   * loads its services from once built — and returns its path
   */
  async compile(basePath: string) {
    const directory = path.resolve(basePath);
    const files = (await findServiceFiles(directory, this.paths, this.exclude))
      // Relative, so that the directory can be moved, and as import specifiers are written
      .map((file) => path.relative(directory, file).split(path.sep).join('/'))
      .sort();
    if (!files.length) {
      throw new ServiceCompilationError(
        `No file to compile in '${directory}': the services must be there before their list is compiled`,
      );
    }

    const compiledFilePath = this.getFilePath(basePath);
    await fs.writeFile(
      compiledFilePath,
      [
        '// Compiled by @alliage/service-loader from the files "config/services.yaml" matches: build again instead of editing it',
        ...files.map((file, index) => `import * as file${index} from ${JSON.stringify(`./${file}`)};`),
        '',
        'export default [',
        ...files.map((file, index) => `  [${JSON.stringify(file)}, file${index}],`),
        '];',
        '',
      ].join('\n'),
    );
    return compiledFilePath;
  }
}
