import fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { describe, beforeAll, afterAll, it, expect } from 'vitest';

import { execute } from '../../../../integration-tests/helpers.js';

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

  it('should install correctly, create the tsconfig.json file and set up the configuration of the other modules', async () => {
    // "--yes": the base path of the services replaces the one of the application ("dist": the
    // sources are TypeScript, which this command, run by Node.js, could not load from "src")
    const { stdout } = await execute(sandbox, 'install', [
      '@alliage/typescript',
      '--env=development',
      '--yes',
    ]);

    const tsConfigFile = `${sandbox.getPath()}/tsconfig.json`;
    expect(fs.existsSync(tsConfigFile)).toBe(true);
    expect(fs.readFileSync(tsConfigFile).toString()).toMatchSnapshot();

    // The next tests build and run the application with what is merged here
    expect(fs.readFileSync(`${sandbox.getPath()}/config/builder.yaml`).toString()).toEqual(
      'tasks:\n  - name: typescript\n    description: Compile TypeScript code\n    params:\n      projectPath: ./tsconfig.json\n',
    );
    expect(fs.readFileSync(`${sandbox.getPath()}/config/services.yaml`).toString()).toEqual(
      "basePath: '$(ALLIAGE_TS_SERVICES_BASEPATH?dist)'\npaths: [ 'services/**/*' ]\n",
    );
    expect(stdout).toContain(
      'Replace "basePath" in config/services.yaml ("dist") with "$(ALLIAGE_TS_SERVICES_BASEPATH?dist)"? yes\n',
    );
    expect(stdout).toContain('add "--use-typescript" to the alliage-scripts commands');

    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString()),
    ).toEqual(
      expect.objectContaining({
        '@alliage/typescript': expect.objectContaining({
          deps: [
            '@alliage/lifecycle',
            '@alliage/di',
            '@alliage/config-loader',
            '@alliage/module-installer',
            '@alliage/builder',
          ],
          envs: ['development'],

          module: '@alliage/typescript',
        }),
      }),
    );
  });

  it('should allow to execute the command with tsx', async () => {
    const { waitCompletion, process: childProcess } = sandbox.run([
      'dummy-process',
      'test',
      '--use-typescript',
      '--ts-services-basepath=src',
      '--ts-project=./tsconfig.json',
      '--env=development',
    ]);

    let output = '';
    childProcess.stdout!.on('data', (chunk) => {
      output += chunk;
    });
    await waitCompletion();
    expect(output).toContain(
      'Hello Alliage TypeScript ! - test - development\nabout to shut down...\nshutting down with signal: @process-manager/SIGNAL/SUCCESS_SHUTDOWN\n',
    );
  });

  it('should load the services from "src" with "tsconfig.json" by default', async () => {
    const { stdout } = await execute(sandbox, 'run', [
      'dummy-process',
      'test',
      '--use-typescript',
      '--env=development',
    ]);

    expect(stdout).toContain('Hello Alliage TypeScript ! - test - development\n');
  });

  it('should exit with the code of the command executed with tsx', async () => {
    // The process manager refuses a process it does not know
    const { stderr, exitCode } = await execute(sandbox, 'run', [
      'unknown-process',
      '--use-typescript',
      '--env=development',
    ]);

    expect(stderr).toContain('dummy-process');
    expect(exitCode).toBe(1);
  });

  it('should fail the build when the code does not compile', async () => {
    const brokenFile = `${sandbox.getPath()}/src/services/Broken.ts`;
    fs.writeFileSync(brokenFile, "export const broken: number = 'not a number';\n");

    const { stdout, stderr, exitCode } = await execute(sandbox, 'build', ['--env=development']);

    fs.rmSync(brokenFile);
    // tsc emits despite the error: the next build must start from nothing
    fs.rmSync(`${sandbox.getPath()}/dist`, { recursive: true, force: true });

    expect(stdout).toEqual('');
    expect(stderr).toContain('CommandError: Command failed: ');
    expect(stderr).toContain(
      "src/services/Broken.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.",
    );
    expect(exitCode).toBe(1);
  });

  it('should compile the configuration and the list of the compiled services after the code', async () => {
    const read = (file: string) => fs.readFileSync(`${sandbox.getPath()}/${file}`).toString();
    const tasks = read('config/builder.yaml');
    fs.writeFileSync(
      `${sandbox.getPath()}/config/builder.yaml`,
      `${tasks}  - name: config\n    description: Compile the configuration\n    params: {}\n  - name: services\n    description: Compile the list of services\n    params:\n      basePath: dist\n`,
    );

    // The build itself loads the services from "src": the list is the one of what "tsc" wrote
    const build = await execute(sandbox, 'build', ['--env=development', '--use-typescript']);
    fs.writeFileSync(`${sandbox.getPath()}/config/builder.yaml`, tasks);

    expect(build).toEqual({ stdout: '', stderr: '', exitCode: 0 });
    expect(read('dist/alliage-services.mjs')).toEqual(
      `// Compiled by @alliage/service-loader from the files "config/services.yaml" matches: build again instead of editing it
import * as file0 from "./services/DummyProcess.js";

export default [
  ["services/DummyProcess.js", file0],
];
`,
    );
    expect(read('dist/config/services.mjs')).toContain(
      '"basePath": env.string("ALLIAGE_TS_SERVICES_BASEPATH", "dist"),',
    );

    const run = await execute(sandbox, 'run', ['dummy-process', 'test']);
    expect(run.stdout).toContain('Hello Alliage TypeScript ! - test - production\n');
    expect(run.exitCode).toBe(0);

    // Production reads the list instead of searching "dist": emptied, the process is not found
    fs.writeFileSync(`${sandbox.getPath()}/dist/alliage-services.mjs`, 'export default [];\n');
    expect((await execute(sandbox, 'run', ['dummy-process', 'test'])).exitCode).toBe(1);

    // The next build must start from nothing
    fs.rmSync(`${sandbox.getPath()}/dist`, { recursive: true });
  });

  it('should compile the TypeScript code and run the compiled version', async () => {
    const { waitCompletion: waitBuildCompletion, process: buildProcess } = sandbox.build([
      '--env=development',
    ]);
    buildProcess.stderr!.pipe(process.stderr);
    buildProcess.stdout!.pipe(process.stdout);

    await waitBuildCompletion();

    // Removing the source directory should ensure that it's the compiled version that is actually executed
    fs.rmSync(`${sandbox.getPath()}/src`, { recursive: true });

    const { waitCompletion: waitRunCompletion, process: runProcess } = sandbox.run([
      'dummy-process',
      'test',
    ]);
    runProcess.stderr!.pipe(process.stderr);

    let output = '';
    runProcess.stdout!.on('data', (chunk) => {
      output += chunk;
    });

    await waitRunCompletion();
    expect(output).toEqual(
      'Hello Alliage TypeScript ! - test - production\nabout to shut down...\nshutting down with signal: @process-manager/SIGNAL/SUCCESS_SHUTDOWN\n',
    );
  });
});
