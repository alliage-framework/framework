import path from 'path';
import os from 'os';
import { execSync } from 'child_process';

import fs from 'fs-extra';
import commandExists from 'command-exists';
import { describe, it, expect, beforeAll, afterAll, afterEach, vi, Mock } from 'vitest';

import { createApp } from '../create-app';

vi.mock('command-exists');
vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();
  return {
    ...actual,
    // Only the dependencies installation is faked: git commands are really executed
    execSync: vi.fn((command: string, options?: object) =>
      / install$/.test(command) ? Buffer.from('') : actual.execSync(command, options),
    ),
  };
});

describe('create-app-cli/create-app', () => {
  let workDir: string;
  let repoDir: string;
  let options: Omit<Parameters<typeof createApp>[0], 'dist' | 'directory'>;

  const git = (command: string) =>
    execSync(`git -c user.name=test -c user.email=test@example.com ${command}`, {
      cwd: repoDir,
      stdio: 'pipe',
    });

  beforeAll(async () => {
    workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'create-alliage-app-test-'));
    repoDir = path.join(workDir, 'repo');

    // Creates a repository looking like the Alliage one
    await fs.outputFile(path.join(repoDir, 'README.md'), 'readme');
    await fs.outputFile(path.join(repoDir, 'packages/dummy/index.js'), 'dummy');
    await fs.outputFile(path.join(repoDir, 'dists/.common/.scripts/install.js'), 'install');
    await fs.outputFile(path.join(repoDir, 'dists/standard/package.json'), '{}');
    await fs.outputFile(path.join(repoDir, 'dists/standard/src/index.ts'), 'standard');
    await fs.outputFile(path.join(repoDir, 'dists/web/package.json'), '{}');
    git('init --quiet --initial-branch=test-branch');
    git('add .');
    git('commit --quiet -m init');

    options = {
      repoUrl: `file://${repoDir}`,
      branch: 'test-branch',
      distsPath: 'dists',
      tempDir: path.join(workDir, 'temp'),
      install: false,
    };
  });

  afterAll(async () => {
    await fs.remove(workDir);
  });

  afterEach(() => {
    vi.mocked(execSync).mockClear();
    vi.mocked(commandExists as unknown as Mock).mockReset();
  });

  const getInstallCalls = () =>
    vi.mocked(execSync).mock.calls.filter(([command]) => / install$/.test(command));

  it('should clone the repository in a new private directory by default', async () => {
    const directory = path.join(workDir, 'app-default-temp-dir');
    const mkdtempSpy = vi.spyOn(fs, 'mkdtemp');

    await createApp({ ...options, tempDir: undefined, dist: 'standard', directory });

    expect(mkdtempSpy).toHaveBeenCalledWith(path.join(os.tmpdir(), 'create-alliage-app-'));
    const tempDir = await mkdtempSpy.mock.results[0].value;
    expect(path.dirname(tempDir)).toEqual(os.tmpdir());
    expect(await fs.pathExists(tempDir)).toBe(false);
    expect(await fs.readFile(path.join(directory, 'src/index.ts'), 'utf8')).toEqual('standard');
    mkdtempSpy.mockRestore();
  });

  it('should create the project from the distribution and the common files', async () => {
    const directory = path.join(workDir, 'app');

    await createApp({ ...options, dist: 'standard', directory });

    expect((await fs.readdir(directory)).sort()).toEqual(['.scripts', 'package.json', 'src']);
    expect(await fs.readFile(path.join(directory, 'src/index.ts'), 'utf8')).toEqual('standard');
    expect(await fs.readFile(path.join(directory, '.scripts/install.js'), 'utf8')).toEqual(
      'install',
    );
    expect(await fs.pathExists(options.tempDir)).toBe(false);
    expect(getInstallCalls()).toEqual([]);
  });

  it('should install the dependencies with the first available package manager', async () => {
    const directory = path.join(workDir, 'app-installed');
    // yarn is not available but bun is
    vi.mocked(commandExists as unknown as Mock).mockImplementation(async (command: string) => {
      if (command === 'yarn') {
        throw new Error('not found');
      }
      return command;
    });

    await createApp({ ...options, dist: 'standard', directory, install: true });

    expect(vi.mocked(commandExists as unknown as Mock).mock.calls).toEqual([['yarn'], ['bun']]);
    expect(getInstallCalls()).toEqual([['bun install', { stdio: 'inherit', cwd: directory }]]);
  });

  it('should fall back on npm when no package manager can be found', async () => {
    const directory = path.join(workDir, 'app-installed-with-npm');
    vi.mocked(commandExists as unknown as Mock).mockRejectedValue(new Error('not found'));

    await createApp({ ...options, dist: 'standard', directory, install: true });

    expect(getInstallCalls()).toEqual([['npm install', { stdio: 'inherit', cwd: directory }]]);
  });

  it('should support repositories having their distributions at their root', async () => {
    const directory = path.join(workDir, 'app-from-root');

    await createApp({ ...options, distsPath: '.', dist: 'packages', directory });

    expect(await fs.readdir(directory)).toEqual(['dummy']);
  });

  it('should fail if the distribution does not exist', async () => {
    const directory = path.join(workDir, 'unknown-app');

    await expect(createApp({ ...options, dist: 'unknown', directory })).rejects.toThrow(
      'The "unknown" distribution does not exist.',
    );
    await expect(createApp({ ...options, dist: '../packages', directory })).rejects.toThrow(
      'The "../packages" distribution does not exist.',
    );
    expect(await fs.pathExists(directory)).toBe(false);
    expect(await fs.pathExists(options.tempDir)).toBe(false);
  });
});
