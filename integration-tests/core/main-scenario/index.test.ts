import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { Sandbox } from '@alliage/sandbox';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import { execute, withFile } from '../../helpers.js';

const md5 = (content: string | Buffer) => createHash('md5').update(content).digest('hex');

const HASH = md5(
  JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../packages/lifecycle/package.json')).toString()).version,
);

// What the "copyFiles" procedure keeps in a registration: the default file each destination
// was installed from
const copied = (module: string, destination: string) => ({
  copyFiles: {
    [destination]: md5(
      fs.readFileSync(path.resolve(__dirname, `../../../packages/${module}/base-files/config.yaml`)),
    ),
  },
});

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
  const writeFile = (file: string, content: string) =>
    fs.writeFileSync(`${sandbox.getPath()}/${file}`, content);
  const writeModules = (modules: object) => writeFile('alliage-modules.json', JSON.stringify(modules));
  /** Makes the local module a new version, with another default file */
  const releaseLocalModule = (version: string, defaultFile: string) => {
    const packageInfo = JSON.parse(readFile('local-module/package.json'));
    writeFile('local-module/package.json', JSON.stringify({ ...packageInfo, version }));
    writeFile('local-module/base-files/local.txt', defaultFile);
  };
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
        procedures: copied('logger', 'config/logger.yaml'),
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
        procedures: copied('builder', 'config/builder.yaml'),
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
        procedures: copied('service-loader', 'config/services.yaml'),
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
        // The file of the application was there before: it is kept, and compared with this
        // default the next time
        procedures: copied('parameters-loader', 'config/parameters.yaml'),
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

    // The built-in procedures, in the order they are registered, and the one the application adds
    expect(stdout).toMatch(
      /^Copy .*\/local-module\/base-files\/local\.txt -> config\/local-module\.txt\nUpdate config\/parameters\.yaml\nThe local module is installed\n$/,
    );
    expect(readFile('config/local-module.txt')).toEqual('Copied from the local module\n');
    expect(readFile('config/parameters.yaml')).toEqual(
      'welcomeMessage: Hello Alliage Core !\nlocalModule:\n  enabled: true\n',
    );
    expect(readFile('note.txt')).toEqual('Written by an installation procedure of the application');
    expect(readModules()).not.toHaveProperty('local-module');
  });

  it('should install the dependencies of a compound without registering it', async () => {
    const { stderr } = await install('./local-bundle');

    const modules = readModules();
    expect(modules).not.toHaveProperty('local-bundle');
    expect(modules['local-module']).toEqual({
      module: './local-module',
      deps: ['@alliage/lifecycle'],
      envs: ['development'],
      hash: md5('1.0.0'),
      // What its procedures returned, for its next installation and its removal
      procedures: {
        copyFiles: { 'config/local-module.txt': md5('Copied from the local module\n') },
        mergeYaml: {
          'config/parameters.yaml': {
            hash: md5(JSON.stringify({ localModule: { enabled: true } })),
            replaced: [],
          },
        },
      },
    });
    // A module registered by its path is imported by the file that path leads to
    expect(readFile('alliage-modules.d.ts')).toMatch(
      /^import type Module\d+ from '\.\/local-module\/index\.js';$/m,
    );
    // Its package.json has no dependency at all
    expect(stderr).toEqual(
      'The manifest of "local-module" depends on @alliage/lifecycle, which its package.json does not list in "dependencies" or "peerDependencies".\n',
    );
  });

  it('should replace a default file nobody modified when a new version changes it', async () => {
    releaseLocalModule('1.1.0', 'Second version\n');

    const { stdout } = await install('./local-module');

    expect(stdout).toMatch(/^Copy .*\/local\.txt -> config\/local-module\.txt\nThe local module is installed\n$/);
    expect(readFile('config/local-module.txt')).toEqual('Second version\n');
    expect(readModules()['local-module'].hash).toEqual(md5('1.1.0'));
  });

  it('should keep a modified file whose default changed, unless it is told to overwrite it', async () => {
    writeFile('config/local-module.txt', 'Mine\n');
    releaseLocalModule('1.2.0', 'Third version\n');

    // Nobody to ask: these tests have no terminal
    const kept = await install('./local-module');

    expect(kept.stdout).toEqual(
      [
        'config/local-module.txt was modified, and the module changed its default file:',
        '- Mine',
        '+ Third version',
        'Overwrite config/local-module.txt with the new default file? no (no terminal to ask: use --yes or --no)',
        'The local module is installed\n',
      ].join('\n'),
    );
    expect(readFile('config/local-module.txt')).toEqual('Mine\n');

    // The question is not asked again for the same default file
    const again = await install('./local-module', '--force');
    expect(again.stdout).toEqual('The local module is installed\n');

    releaseLocalModule('1.3.0', 'Fourth version\n');
    const overwritten = await install('./local-module', '--yes');

    expect(overwritten.stdout).toContain(
      'Overwrite config/local-module.txt with the new default file? yes\n',
    );
    expect(readFile('config/local-module.txt')).toEqual('Fourth version\n');
  });

  it('should refuse a module whose dependencies are not modules of the project', async () => {
    const packageInfo = JSON.parse(readFile('local-module/package.json'));
    const modules = readModules();

    await withFile(
      sandbox,
      'local-module/package.json',
      JSON.stringify({
        ...packageInfo,
        version: '2.0.0',
        alliageManifest: {
          ...packageInfo.alliageManifest,
          dependencies: ['@alliage/lifecycle', 'not-installed'],
        },
      }),
      async () => {
        const { stderr, exitCode } = await install('./local-module');

        expect(stderr).toContain(
          '"not-installed", which "local-module" depends on, is not an Alliage module of the project: add it first',
        );
        expect(exitCode).toBe(1);
      },
    );
    expect(readModules()).toEqual(modules);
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

  describe('with the modules the project depends on', () => {
    // The scenario depends on nothing: what it registered is all there is to install
    const withDependencies = (callback: () => Promise<void>) =>
      withFile(
        sandbox,
        'package.json',
        JSON.stringify({
          name: 'main-scenario',
          type: 'module',
          dependencies: { '@alliage/parameters-loader': '*', '@alliage/framework': '*' },
          devDependencies: { '@alliage/builder': '*', 'not-installed': '*' },
        }),
        callback,
      );

    it('should tell what is not installed, and fail, without installing it', async () => {
      const { '@alliage/parameters-loader': _removed, ...modules } = readModules();
      writeModules({
        ...modules,
        '@alliage/builder': { ...modules['@alliage/builder'], hash: 'outdated' },
      });
      writeFile('alliage-modules.d.ts', '// Edited\n');

      await withDependencies(async () => {
        const { stdout, stderr, exitCode } = await install('--check');

        expect(stdout).toEqual('');
        expect(stderr).toEqual(
          [
            '@alliage/parameters-loader is not installed',
            '@alliage/builder is installed in another version',
            './alliage-modules.d.ts is out of date',
            'Run "alliage-scripts install" to fix it.\n',
          ].join('\n'),
        );
        expect(exitCode).toBe(1);
      });
      expect(readModules()).not.toHaveProperty('@alliage/parameters-loader');
      expect(readFile('alliage-modules.d.ts')).toEqual('// Edited\n');
    });

    it('should install every module of the project when none is given', async () => {
      await withDependencies(async () => {
        const { stdout, stderr, exitCode } = await install();

        // Their configuration files are there already
        expect(stdout).toEqual('');
        expect(stderr).toEqual('');
        expect(exitCode).toBe(0);

        const modules = readModules();
        expect(modules['@alliage/parameters-loader'].hash).toEqual(HASH);
        expect(modules['@alliage/builder'].hash).toEqual(HASH);
        expect(readFile('alliage-modules.d.ts')).toContain("from '@alliage/parameters-loader';");

        const checked = await install('--check');
        expect(checked.stderr).toEqual('');
        expect(checked.exitCode).toBe(0);
      });
    });
  });

  describe('removing a module', () => {
    it('should refuse to remove a module that others depend on', async () => {
      const { stderr, exitCode } = await install('@alliage/lifecycle', '--remove');

      expect(stderr).toContain(
        '"@alliage/lifecycle" can\'t be removed, as long as what depends on it is installed: @alliage/module-installer, ',
      );
      expect(exitCode).toBe(1);
      expect(readModules()).toHaveProperty('@alliage/lifecycle');
    });

    it('should undo what its installation did, and tell it', async () => {
      const { stdout, stderr, exitCode } = await execute(
        sandbox,
        'install',
        ['./local-module', '--remove', '--env=development'],
        { LOG_LEVEL: 'info' },
      );

      // In the opposite order of the installation. The file is the default one: nothing to ask
      expect(stdout).toEqual('Update config/parameters.yaml\nRemove config/local-module.txt\n');
      expect(exitCode).toBe(0);
      expect(fs.existsSync(`${sandbox.getPath()}/config/local-module.txt`)).toBe(false);
      expect(readFile('config/parameters.yaml')).toEqual('welcomeMessage: Hello Alliage Core !\n');
      expect(readModules()).not.toHaveProperty('local-module');
      // The procedure of the application does not say how to revert what it did
      expect(readFile('note.txt')).toEqual('Written by an installation procedure of the application');
      expect(stderr.trim().split('\n').map((line) => JSON.parse(line))).toEqual([
        {
          level: 'info',
          time: expect.any(String),
          scope: 'module-installer',
          module: 'local-module',
          message: 'Module uninstalled',
        },
      ]);
    });

    it('should find nothing left to undo the second time, and refuse what is not a module', async () => {
      // Its package is still there, which may be a compound: what it did is undone again
      const { stdout, stderr, exitCode } = await install('./local-module', '--remove', '--yes');

      expect(stdout).toEqual('');
      expect(stderr).toEqual('');
      expect(exitCode).toBe(0);

      const unknown = await install('not-a-package', '--remove');
      expect(unknown.stderr).toContain('"not-a-package" is not an installed module');
      expect(unknown.exitCode).toBe(1);
    });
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

// The scenario above runs with tsx, which resolves more than Node.js does: this one does not
describe('Main scenario, run by Node.js itself', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
    sandboxConfig: 'alliage-sandbox-config.node.json',
  });

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  it('should load a module registered by the path of its directory', async () => {
    const modulesFile = `${sandbox.getPath()}/alliage-modules.json`;
    fs.writeFileSync(
      modulesFile,
      JSON.stringify({
        ...JSON.parse(fs.readFileSync(modulesFile).toString()),
        // As the installer registers it: Node.js does not import a directory
        'local-module': { module: './local-module', deps: ['@alliage/lifecycle'] },
      }),
    );

    const { stdout, stderr, exitCode } = await execute(sandbox, 'run', []);

    expect(stderr).toEqual('');
    expect(stdout).toEqual('Local module loaded\n');
    expect(exitCode).toBe(0);
  });
});
