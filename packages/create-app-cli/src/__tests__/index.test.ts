import path from 'path';

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { createApp } from '../create-app';

vi.mock('../create-app');

describe('create-app-cli', () => {
  const originalArgv = process.argv;
  const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);

  // The CLI runs as soon as the file is imported
  const runCli = async (...args: string[]) => {
    process.argv = ['node', 'create-alliage-app', ...args];
    vi.resetModules();
    await import('../index');
  };

  beforeEach(() => {
    vi.mocked(createApp).mockReset();
    logSpy.mockClear();
    errorSpy.mockClear();
    exitSpy.mockClear();
  });

  afterEach(() => {
    process.argv = originalArgv;
  });

  it('should create the app with the default options', async () => {
    vi.mocked(createApp).mockResolvedValue(undefined);

    await runCli('rest', 'my-api');

    await vi.waitFor(() => expect(logSpy).toHaveBeenCalledTimes(2));
    expect(createApp).toHaveBeenCalledTimes(1);
    expect(createApp).toHaveBeenCalledWith(
      expect.objectContaining({
        dist: 'rest',
        directory: 'my-api',
        repoUrl: 'https://github.com/alliage-framework/framework.git',
        branch: 'beta',
        distsPath: 'dists',
        install: true,
      }),
    );
    // Left to createApp(), which makes a directory of its own
    expect(vi.mocked(createApp).mock.calls[0][0].tempDir).toBeUndefined();
    expect(logSpy).toHaveBeenNthCalledWith(1, '⚙️  Installing "rest" distribution...');
    expect(logSpy).toHaveBeenNthCalledWith(
      2,
      `✅ Your project has been successfully created in ${path.resolve('my-api')}`,
    );
    expect(exitSpy).not.toHaveBeenCalled();
  });

  it('should allow to override the options', async () => {
    vi.mocked(createApp).mockResolvedValue(undefined);

    await runCli(
      'custom',
      'my-app',
      '--repoUrl=https://example.com/dists.git',
      '--branch=main',
      '--distsPath=.',
      '--tempDir=/tmp/test',
      '--no-install',
    );

    await vi.waitFor(() => expect(logSpy).toHaveBeenCalledTimes(2));
    expect(createApp).toHaveBeenCalledWith(
      expect.objectContaining({
        dist: 'custom',
        directory: 'my-app',
        repoUrl: 'https://example.com/dists.git',
        branch: 'main',
        distsPath: '.',
        tempDir: '/tmp/test',
        install: false,
      }),
    );
  });

  it('should display the error and exit with a failure code if the creation fails', async () => {
    vi.mocked(createApp).mockRejectedValue(new Error('The "rest" distribution does not exist.'));

    await runCli('rest', 'my-api');

    await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(1));
    expect(errorSpy).toHaveBeenCalledWith('The "rest" distribution does not exist.');
    expect(logSpy).toHaveBeenCalledTimes(1);
  });
});
