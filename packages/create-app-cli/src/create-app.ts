import path from 'path';
import os from 'os';
import { execSync } from 'child_process';

import { simpleGit } from 'simple-git';
import fs from 'fs-extra';
import commandExists from 'command-exists';

export type Options = {
  /** Name of the distribution to install */
  dist: string;
  /** Directory in which the project must be created */
  directory: string;
  /** Git repository containing the distributions */
  repoUrl: string;
  /** Branch of the repository to use */
  branch: string;
  /** Directory of the repository containing the distributions ("." for its root) */
  distsPath: string;
  /**
   * Directory in which the repository is temporarily cloned (a new one in the system's temporary
   * directory by default)
   */
  tempDir?: string;
  /** Whether or not the dependencies must be installed */
  install: boolean;
};

const COMMON_FILES_DIR = '.common';
// Sorted by order of preference
const PACKAGE_MANAGERS = ['yarn', 'bun', 'pnpm', 'npm'];

async function installDeps(directory: string) {
  let selectedManager = 'npm'; // default fallback
  for (const manager of PACKAGE_MANAGERS) {
    try {
      if (await commandExists(manager)) {
        selectedManager = manager;
        break;
      }
    } catch {
      continue;
    }
  }

  execSync(`${selectedManager} install`, { stdio: 'inherit', cwd: directory });
}

async function fetchDists({ repoUrl, branch, distsPath }: Options, tempDir: string) {
  const isRoot = path.normalize(distsPath) === '.';
  // The distributions may only be a small part of the repository so we fetch as little as possible
  await simpleGit().clone(repoUrl, tempDir, [
    '--branch',
    branch,
    '--depth',
    '1',
    ...(isRoot ? [] : ['--filter=blob:none', '--sparse']),
  ]);
  if (!isRoot) {
    await simpleGit(tempDir).raw(['sparse-checkout', 'set', distsPath]);
  }

  return path.resolve(tempDir, distsPath);
}

export async function createApp(options: Options) {
  const { dist, directory, install } = options;

  let { tempDir } = options;
  if (tempDir) {
    await fs.remove(tempDir);
    await fs.ensureDir(tempDir);
  } else {
    // What is cloned is then run by the package manager: on a shared machine, a directory with
    // a known name could be prepared or altered by someone else
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'create-alliage-app-'));
  }

  const distsDir = await fetchDists(options, tempDir);
  try {
    const distDir = path.resolve(distsDir, dist);
    if (path.dirname(distDir) !== distsDir || !(await fs.pathExists(distDir))) {
      throw new Error(`The "${dist}" distribution does not exist.`);
    }

    // Copy dist in project's directory
    await fs.copy(distDir, directory);

    // Copy common files if they exist
    const commonDir = path.join(distsDir, COMMON_FILES_DIR);
    if (await fs.pathExists(commonDir)) {
      await fs.copy(commonDir, directory);
    }
  } finally {
    await fs.remove(tempDir);
  }

  if (install) {
    await installDeps(directory);
  }
}
