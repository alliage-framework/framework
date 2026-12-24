import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { Sandbox } from '@alliage/sandbox';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const HASH = createHash('md5')
  .update(
    JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../packages/lifecycle/package.json')).toString()).version,
  )
  .digest('hex');

describe('Main scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  it('should install correctly all the modules by updating the alliage-modules.json and copying the configuration files', async () => {
    const modules = [
      '@alliage/process-manager',
      '@alliage/builder',
      '@alliage/parameters-loader',
      '@alliage/events-listener-loader',
      '@alliage/error-handler',
    ];

    for (const module of modules) {
      const { waitCompletion, process: childProcess } = sandbox.install([module, '--env=development']);

      childProcess.stderr.pipe(process.stderr);
      childProcess.stdout.pipe(process.stdout);
      await waitCompletion();
    }

    const builderConfigFile = `${sandbox.getPath()}/config/builder.yaml`;
    expect(fs.existsSync(builderConfigFile)).toBe(true);
    expect(fs.readFileSync(builderConfigFile).toString()).toMatchSnapshot();

    const servicesConfigFile = `${sandbox.getPath()}/config/services.yaml`;
    expect(fs.existsSync(servicesConfigFile)).toBe(true);
    expect(fs.readFileSync(servicesConfigFile).toString()).toMatchSnapshot();

    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual({
      '@alliage/lifecycle': {
        module: '@alliage/lifecycle',
        deps: ['@alliage/di'],
        envs: [],
        hash: HASH,
      },
      '@alliage/module-installer': {
        module: '@alliage/module-installer',
        deps: ['@alliage/di', '@alliage/lifecycle'],
        envs: ['development'],
        hash: HASH,
      },
      '@alliage/di': {
        module: '@alliage/di',
        deps: [],
        envs: [],
        hash: HASH,
      },
      '@alliage/config-loader': {
        module: '@alliage/config-loader',
        deps: ['@alliage/di', '@alliage/lifecycle'],
        envs: [],
        hash: HASH,
      },
      '@alliage/builder': {
        module: '@alliage/builder',
        deps: [
          '@alliage/config-loader',
          '@alliage/di',
          '@alliage/lifecycle',
          '@alliage/module-installer',
        ],
        envs: ['development'],
        hash: HASH,
      },
      '@alliage/service-loader': {
        module: '@alliage/service-loader',
        deps: [
          '@alliage/config-loader',
          '@alliage/di',
          '@alliage/lifecycle',
          '@alliage/module-installer',
        ],
        envs: [],
        hash: HASH,
      },
      '@alliage/parameters-loader': {
        module: '@alliage/parameters-loader',
        deps: [
          '@alliage/config-loader',
          '@alliage/di',
          '@alliage/lifecycle',
          '@alliage/module-installer',
        ],
        envs: [],
        hash: HASH,
      },
      '@alliage/process-manager': {
        module: '@alliage/process-manager',
        deps: [
          '@alliage/config-loader',
          '@alliage/di',
          '@alliage/lifecycle',
          '@alliage/service-loader',
        ],
        envs: [],
        hash: HASH,
      },
      '@alliage/events-listener-loader': {
        deps: ['@alliage/di', '@alliage/lifecycle', '@alliage/service-loader'],
        module: '@alliage/events-listener-loader',
        envs: [],
        hash: HASH,
      },
      '@alliage/error-handler': {
        deps: [],
        envs: [],
        hash: HASH,
        module: '@alliage/error-handler',
      },
    });
  });

  it('should execute the DummyProcess', async () => {
    const { waitCompletion, process: childProcess } = sandbox.run(['dummy-process', 'test']);

    let output = '';
    childProcess.stdout.on('data', (chunk) => {
      output += chunk;
    });
    await waitCompletion();
    expect(output).toEqual(
      'Test pre execute\nHello Alliage Core ! - test - production\nabout to shut down...\nTest pre terminate\nshutting down with signal: @process-manager/SIGNAL/SUCCESS_SHUTDOWN\n',
    );
  });

  it('should display errors gracefully', async () => {
    const { waitCompletion, process: childProcess } = sandbox.run(['error-process']);

    let output = '';
    childProcess.stderr.on('data', (chunk) => {
      output += chunk;
    });
    await waitCompletion();

    expect(output).toMatch(
      /^DummyError: A dummy error occured\nprop1:\ntest_prop1 \n\nprop2:\n\[ 'test_prop2-1', 'test_prop2-2' \] \n\nstack trace:\n.*$/gm,
    );
  });

  it('should execute the shell builder according to the configutation', async () => {
    fs.writeFileSync(
      `${sandbox.getPath()}/config/builder.yaml`,
      `
tasks:
  -
    name: shell
    description: Test builder
    params:
      cmd: 'echo "This is a test" > test-builder.txt'
`,
    );

    const { waitCompletion, process: childProcess } = sandbox.build(['--env=development']);

    let output = '';
    childProcess.stdout.on('data', (chunk) => {
      output += chunk;
    });
    await waitCompletion();
    expect(output).toEqual('Running task: Test builder...\n');

    const testBuilderFile = `${sandbox.getPath()}/test-builder.txt`;
    expect(fs.existsSync(testBuilderFile)).toBe(true);
    expect(fs.readFileSync(testBuilderFile).toString()).toEqual('This is a test\n');
  });

  it('should end with a failure when a build task fails', async () => {
    fs.writeFileSync(
      `${sandbox.getPath()}/config/builder.yaml`,
      `
tasks:
  -
    name: shell
    description: Failing task
    params:
      cmd: 'exit 3'
`,
    );

    const { waitCompletion, process: childProcess } = sandbox.build(['--env=development']);

    let errorOutput = '';
    childProcess.stderr.on('data', (chunk) => {
      errorOutput += chunk;
    });
    await waitCompletion();

    // Displayed by the error handler, which must not turn the failure into a success
    expect(errorOutput).toContain('CommandError: Command failed: exit 3');
    expect(childProcess.exitCode).toEqual(1);
  });

  // Last: the entry it adds cannot be imported, which the development environment would do
  it('should run in production without its development-only modules installed', async () => {
    const modulesFile = `${sandbox.getPath()}/alliage-modules.json`;
    fs.writeFileSync(
      modulesFile,
      JSON.stringify({
        ...JSON.parse(fs.readFileSync(modulesFile).toString()),
        'not-installed': { module: 'not-installed', deps: [], envs: ['development'] },
      }),
    );

    const { waitCompletion, process: childProcess } = sandbox.run(['dummy-process', 'test']);

    let output = '';
    childProcess.stdout.on('data', (chunk) => {
      output += chunk;
    });
    await waitCompletion();

    expect(output).toContain('Hello Alliage Core ! - test - production\n');
    expect(childProcess.exitCode).toEqual(0);
  });
});
