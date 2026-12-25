import path from 'path';
import crypto from 'crypto';
import { promises as fs } from 'fs';
import { createRequire } from 'node:module';

import { ModulesDefinition } from '@alliage/framework';

const ownRequire = createRequire(import.meta.url);

export const LOCAL_MODULE_PATTERN = /^\.{0,2}(\/.*)+$/;
export const MODULES_DEFINITION_PATH = './alliage-modules.json';

/** An entry of `alliage-modules.json`, with what the module installer keeps in it */
export type ModuleRegistration = ModulesDefinition[string] & {
  /** MD5 of the installed version: the module is installed again when it changes */
  hash?: string;
  /** What each installation procedure returned, by procedure name */
  procedures?: Record<string, unknown>;
};

export type ModuleRegistrations = Record<string, ModuleRegistration>;

export interface PackageInfo {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  alliageManifest?: unknown;
  [key: string]: unknown;
}

export function md5(content: crypto.BinaryLike) {
  return crypto.createHash('md5').update(content).digest('hex');
}

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

export function readModules() {
  return readJson<ModuleRegistrations>(MODULES_DEFINITION_PATH);
}

/**
 * The `package.json` of a package, given by its name or by its path. A name is resolved from the
 * project's root first, as the framework does, then from the module installer's own location,
 * which sees its peers in the layouts where the project does not.
 */
function resolvePackageJson(moduleName: string) {
  const file = `${moduleName}/package.json`;
  if (LOCAL_MODULE_PATTERN.test(moduleName)) {
    return path.resolve(file);
  }
  try {
    return createRequire(path.resolve('./package.json')).resolve(file);
  } catch {
    return ownRequire.resolve(file);
  }
}

/** The path and the `package.json` of a package, or nothing when it can't be resolved */
export async function readPackage(moduleName: string) {
  try {
    const packageJsonPath = resolvePackageJson(moduleName);
    return {
      modulePath: path.dirname(packageJsonPath),
      packageInfo: await readJson<PackageInfo>(packageJsonPath),
    };
  } catch {
    return undefined;
  }
}
