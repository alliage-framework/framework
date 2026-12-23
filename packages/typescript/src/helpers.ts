import * as path from 'path';
import * as fs from 'fs';
import { createRequire } from 'module';
import { promisify } from 'util';

const accessAsync = promisify(fs.access);

export async function getBinaryPath(bin: string) {
  const binPath = path.resolve(`./node_modules/.bin/${bin}`);
  // Check for the base path first
  try {
    const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
    const existenceChecks = exts.map((ext) =>
      accessAsync(binPath + ext, fs.constants.F_OK).then(() => binPath + ext),
    );

    const validPath = await Promise.any(existenceChecks);
    return validPath;
  } catch {
    throw new Error(`Can't access "${bin}" binary. Please check it has been properly installed`);
  }
}

/**
 * Path of a file of one of the application's packages (ex: "tsx/cli"), to run it with Node.js
 * itself: the binaries of "node_modules/.bin" can only be run through a shell on Windows.
 */
export function getModulePath(request: string) {
  try {
    return createRequire(path.resolve('./package.json')).resolve(request);
  } catch {
    throw new Error(`Can't access "${request}". Please check it has been properly installed`);
  }
}
