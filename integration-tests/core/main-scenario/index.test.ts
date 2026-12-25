import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { Sandbox } from '@alliage/sandbox';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import { execute } from '../../helpers.js';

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

  const readFile = (file: string) => fs.readFileSync(`${sandbox.getPath()}/${file}`).toString();
  const readModules = () => JSON.parse(readFile('alliage-modules.json'));
  const writeModules = (modules: object) =>
    fs.writeFileSync(`${sandbox.getPath()}/alliage-modules.json`, JSON.stringify(modules));
  const install = (...args: string[]) => execute(sandbox, 'install', [...args, '--env=development']);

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

    expect(readFile('config/logger.yaml')).toEqual(
      fs.readFileSync(path.resolve(__dirname, '../../../packages/logger/base-files/config.yaml')).toString(),
    );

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
      // Installed as a dependency of the modules that log
      '@alliage/logger': {
        module: '@alliage/logger',
        deps: [
          '@alliage/config-loader',
          '@alliage/di',
          '@alliage/lifecycle',
          '@alliage/module-installer',
        ],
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
          '@alliage/logger',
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
          '@alliage/logger',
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
          '@alliage/logger',
        ],
        envs: [],
        hash: HASH,
      },
      '@alliage/events-listener-loader': {
        deps: ['@alliage/di', '@alliage/lifecycle', '@alliage/service-loader', '@alliage/logger'],
        module: '@alliage/events-listener-loader',
        envs: [],
        hash: HASH,
      },
      '@alliage/error-handler': {
        deps: ['@alliage/di', '@alliage/logger'],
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

    const { stdout, stderr } = await execute(sandbox, 'build', ['--env=development'], {
      LOG_LEVEL: 'info',
    });

    // The standard output is left to the tasks; what the build does is logged
    expect(stdout).toEqual('');
    expect(
      stderr
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
        .filter(({ scope }) => scope === 'builder'),
    ).toEqual([
      {
        level: 'info',
        time: expect.any(String),
        scope: 'builder',
        task: 'shell',
        description: 'Test builder',
        message: 'Task starting',
      },
      {
        level: 'info',
        time: expect.any(String),
        scope: 'builder',
        task: 'shell',
        description: 'Test builder',
        durationMs: expect.any(Number),
        message: 'Task done',
      },
    ]);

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

  it('should generate the types of the installed modules', () => {
    const types = readFile('alliage-modules.d.ts');

    for (const module of Object.keys(readModules())) {
      expect(types).toMatch(new RegExp(`^import type Module\\d+ from '${module}';$`, 'm'));
    }
    expect(types).toMatch(/^ {2}interface ServiceRegistry extends ServicesOf<Module0>, .*ServicesOf<Module10> \{\}$/m);
    expect(types).toMatch(/^ {2}interface ParameterRegistry extends ParametersOf<Module0>, .*ParametersOf<Module10> \{\}$/m);
  });

  it('should not install again a module whose version did not change', async () => {
    const modules = readModules();
    writeModules({ ...modules, '@alliage/builder': { ...modules['@alliage/builder'], envs: [] } });

    const { stdout } = await install('@alliage/builder');

    expect(stdout).toEqual('');
    expect(readModules()['@alliage/builder'].envs).toEqual([]);
  });

  it('should install again a module whose registration is outdated', async () => {
    const modules = readModules();
    writeModules({
      ...modules,
      '@alliage/builder': { ...modules['@alliage/builder'], envs: [], hash: 'outdated' },
    });

    await install('@alliage/builder');

    expect(readModules()['@alliage/builder']).toEqual(
      expect.objectContaining({ envs: ['development'], hash: HASH }),
    );
  });

  it('should ignore a package that is not an Alliage module', async () => {
    const modules = readModules();

    const { stdout, stderr } = await install('@alliage/framework');
    expect(stdout).toEqual('');
    expect(stderr).toEqual('');

    // A package that can't be resolved is not a failure either, but it is said
    const unresolved = await install('not-a-package');
    expect(unresolved.stderr).toEqual('"not-a-package" can\'t be resolved: nothing was installed.\n');
    expect(unresolved.exitCode).toBe(0);

    expect(readModules()).toEqual(modules);
  });

  it('should reject an invalid manifest', async () => {
    const { stderr, exitCode } = await install('./invalid-module');

    expect(stderr).toContain("ManifestValidationError: Invalid manifest in: './invalid-module'");
    expect(stderr).toContain('Invalid option: expected one of "compound"|"module"');
    expect(stderr).toContain('Unrecognized key: "unknownProcedure"');
    expect(readModules()).not.toHaveProperty('invalid-module');
    expect(exitCode).toBe(1);
  });

  it('should reject an unknown installation phase', async () => {
    const { stderr, exitCode } = await install('./local-module', 'dependencies,unknown');

    expect(stderr).toContain(
      'Unknown installation phase: "unknown". Available phases: dependencies, procedures, registration',
    );
    expect(exitCode).toBe(1);
  });

  it('should only run the requested installation phases', async () => {
    const { stdout } = await install('./local-module', 'procedures');

    // The "copyFiles" procedure, and the one the application adds
    expect(stdout).toMatch(/^Copy .*\/local-module\/base-files\/local\.txt -> config\/local-module\.txt\n$/);
    expect(readFile('config/local-module.txt')).toEqual('Copied from the local module\n');
    expect(readFile('note.txt')).toEqual('Written by an installation procedure of the application');
    expect(readModules()).not.toHaveProperty('local-module');
  });

  it('should install the dependencies of a compound without registering it', async () => {
    await install('./local-bundle');

    const modules = readModules();
    expect(modules).not.toHaveProperty('local-bundle');
    expect(modules['local-module']).toEqual({
      module: './local-module',
      deps: ['@alliage/lifecycle'],
      envs: ['development'],
      hash: createHash('md5').update('1.0.0').digest('hex'),
    });
    // A module registered by its path can't be imported by TypeScript as it is
    expect(readFile('alliage-modules.d.ts')).not.toContain('local-module');
  });

  it('should tell what an installation does', async () => {
    // Installed again: its registration is removed, its configuration file is still there
    const { '@alliage/parameters-loader': _removed, ...modules } = readModules();
    writeModules(modules);
    const { stderr, exitCode } = await execute(
      sandbox,
      'install',
      ['@alliage/parameters-loader', '--env=development'],
      { LOG_LEVEL: 'info' },
    );

    expect(exitCode).toEqual(0);
    expect(stderr.trim().split('\n').map((line) => JSON.parse(line))).toEqual([
      {
        level: 'info',
        time: expect.any(String),
        scope: 'module-installer',
        module: '@alliage/parameters-loader',
        version: JSON.parse(
          fs.readFileSync(path.resolve(__dirname, '../../../packages/parameters-loader/package.json')).toString(),
        ).version,
        message: 'Module installed',
      },
    ]);
    expect(readModules()).toHaveProperty('@alliage/parameters-loader');
  });

  it('should only load a module in the environments of its manifest', async () => {
    const development = await execute(sandbox, 'run', ['dummy-process', 'test', '--env=development']);
    const production = await execute(sandbox, 'run', ['dummy-process', 'test']);

    expect(development.stdout).toMatch(/^Local module loaded\nTest pre execute\n/);
    expect(production.stdout).toMatch(/^Test pre execute\n/);
  });

  // Last: the entry it adds cannot be imported, which the development environment would do
  it('should run in production without its development-only modules installed', async () => {
    writeModules({
      ...readModules(),
      'not-installed': { module: 'not-installed', deps: [], envs: ['development'] },
    });

    const { stdout, exitCode } = await execute(sandbox, 'run', ['dummy-process', 'test']);

    expect(stdout).toContain('Hello Alliage Core ! - test - production\n');
    expect(exitCode).toEqual(0);
  });
});
