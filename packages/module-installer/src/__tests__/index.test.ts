import { createHash } from 'crypto';
import { z } from 'zod';
import { describe, it, expect, beforeEach, afterEach, vi, MockInstance } from 'vitest';

import { Arguments, InstallScript } from '@alliage/framework';
import { ServiceContainer, instanceOf } from '@alliage/di';
import { EventManager, InstallEvent } from '@alliage/lifecycle';

import ModuleInstallerModule, {
  AbstractInstallationProcedure,
  FileCopyInstallationProcedure,
  InstallationProcedureContext,
  ManifestValidationError,
  MessageInstallationProcedure,
  YamlMergeInstallationProcedure,
  generateModulesTypes,
} from '..';
import {
  InstallationPhasesInitEvent,
  InstallationPhaseStartEvent,
  InstallationSchemaValidationEvent,
  InstallationPhaseEndEvent,
  ModuleUninstalledEvent,
} from '../events';
import { capture, createProject } from './helpers';

vi.mock(import('@alliage/framework'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    InstallScript: class InstallScriptMock {
      execute() {}
    } as unknown as typeof InstallScript,
  };
});

const hash = (version: string) => createHash('md5').update(version).digest('hex');

const manifest = (alliageManifest: object, name = 'test-module', version = '0.0.1') => ({
  name,
  version,
  alliageManifest,
});

/** Records what it is asked to do, and returns the state it is created with */
class DummyProcedure extends AbstractInstallationProcedure<z.ZodBoolean, unknown> {
  static calls: [string, ...unknown[]][] = [];

  constructor(
    private name = 'dummy',
    private state?: unknown,
  ) {
    super();
  }

  getName() {
    return this.name;
  }

  getParamsSchema() {
    return z.boolean();
  }

  proceed(_manifest: object, modulePath: string, context: InstallationProcedureContext) {
    DummyProcedure.calls.push([`proceed ${this.name}`, modulePath, context.state]);
    return this.state;
  }

  revert(_manifest: object, modulePath: string, context: InstallationProcedureContext) {
    DummyProcedure.calls.push([`revert ${this.name}`, modulePath, context.state]);
  }
}

describe('module-installer', () => {
  describe('ModuleInstallerModule', () => {
    const module = new ModuleInstallerModule();

    describe('#getEventHandlers', () => {
      it('should listen to the install event', () => {
        expect(module.getEventHandlers()).toEqual([
          { type: '@lifecycle/INSTALL_EVENTS/INSTALL', listener: module.handleInstall },
        ]);
      });
    });

    describe('#provides', () => {
      it('should register the built-in installation procedures', () => {
        const sc = new ServiceContainer();
        vi.spyOn(sc, 'registerService');

        module.provides.forEach((definition) => sc.register(definition));

        expect(vi.mocked(sc.registerService).mock.calls).toEqual([
          ['@module-installer/INSTALLATION_PROCEDURE/FILE_COPY', FileCopyInstallationProcedure, [instanceOf(EventManager)]],
          ['@module-installer/INSTALLATION_PROCEDURE/YAML_MERGE', YamlMergeInstallationProcedure, []],
          ['@module-installer/INSTALLATION_PROCEDURE/MESSAGE', MessageInstallationProcedure, []],
        ]);
      });
    });

    describe('#handleInstall', () => {
      let project: ReturnType<typeof createProject>;
      let stdout: ReturnType<typeof capture>;
      let stderr: ReturnType<typeof capture>;
      let installScriptExecuteMock: MockInstance<InstallScript['execute']>;
      let eventManager: EventManager;
      let serviceContainer: ServiceContainer;

      const phasesInitHandler = vi.fn();
      const phaseStartHandler = vi.fn();
      const schemaValidationHandler = vi.fn();
      const phaseEndHandler = vi.fn();
      const uninstalledHandler = vi.fn();

      const install = (...args: string[]) =>
        module.handleInstall(
          new InstallEvent({
            serviceContainer,
            arguments: Arguments.create({}, args),
            env: 'test',
          }),
        );
      /** The arguments of the installation scripts that were started */
      const scripts = () =>
        installScriptExecuteMock.mock.calls.map(([args, env]) => {
          expect(env).toEqual('test');
          expect(args.get('env')).toEqual('test');
          return args.getRemainingArgs();
        });
      const addProcedures = (...procedures: DummyProcedure[]) =>
        procedures.forEach((procedure) =>
          serviceContainer.addService(`${procedure.getName()}_procedure`, procedure),
        );

      beforeEach(() => {
        project = createProject({
          'package.json': { name: 'app', dependencies: { 'test-module': '*' } },
          'alliage-modules.json': {
            module1: { module: 'module1', deps: [], envs: [], hash: hash('1.0.0') },
          },
          'node_modules/module1/package.json': manifest({ type: 'module', dependencies: [] }, 'module1', '1.0.0'),
          'node_modules/module2/package.json': manifest({ type: 'module', dependencies: [] }, 'module2', '1.0.0'),
          'node_modules/not-a-module/package.json': { name: 'not-a-module', version: '1.0.0' },
        });
        stdout = capture('stdout');
        stderr = capture('stderr');
        installScriptExecuteMock = vi.spyOn(InstallScript.prototype, 'execute');
        DummyProcedure.calls = [];

        eventManager = new EventManager();
        eventManager.on(InstallationPhasesInitEvent, phasesInitHandler);
        eventManager.on(InstallationPhaseStartEvent, phaseStartHandler);
        eventManager.on(InstallationSchemaValidationEvent, schemaValidationHandler);
        eventManager.on(InstallationPhaseEndEvent, phaseEndHandler);
        eventManager.on(ModuleUninstalledEvent, uninstalledHandler);
        serviceContainer = new ServiceContainer();
        serviceContainer.addService('event_manager', eventManager);
      });

      afterEach(() => {
        project.clear();
        vi.restoreAllMocks();
        vi.resetAllMocks();
        process.exitCode = undefined;
      });

      describe('installing a module', () => {
        it('should start with the dependencies phase if no phases are specified', async () => {
          const packageInfo = manifest({
            type: 'module',
            dependencies: ['module1', 'module2'],
            installationProcedures: { foo: 'bar' },
          });
          project.write('node_modules/test-module/package.json', {
            ...packageInfo,
            peerDependencies: { module1: '*' },
            dependencies: { module2: '*' },
          });

          phasesInitHandler.mockImplementationOnce((event: InstallationPhasesInitEvent) => {
            expect(event.getEnv()).toEqual('test');
            expect(event.getDefaultPhases()).toEqual(['dependencies', 'procedures', 'registration']);
            expect(event.getAvailablePhases()).toEqual(['dependencies', 'procedures', 'registration']);

            event.setDefaultPhases(['dependencies', 'procedures', 'registration', 'test-phase']);
            event.setAvailablePhases(['dependencies', 'procedures', 'registration', 'test-phase']);
          });

          phaseStartHandler.mockImplementationOnce((event: InstallationPhaseStartEvent) => {
            expect(event.getModuleName()).toEqual('test-module');
            expect(event.getModulePath()).toEqual(`${project.root}/node_modules/test-module`);
            expect(event.getPackageInfo()).toEqual(expect.objectContaining(packageInfo));
            expect(event.getManifest()).toEqual(packageInfo.alliageManifest);
            expect(event.getCurrentPhase()).toEqual('dependencies');
            expect(event.getNextPhases()).toEqual(['procedures', 'registration', 'test-phase']);
            expect(event.getEnv()).toEqual('test');

            event.setManifest({
              ...event.getManifest(),
              installationProcedures: { foo: 'bar', test: 42 },
            });
            event.setNextPhases(['procedures', 'registration']);
          });

          schemaValidationHandler.mockImplementationOnce(
            (event: InstallationSchemaValidationEvent) => {
              expect(event.getModuleName()).toEqual('test-module');
              expect(event.getManifest().installationProcedures).toEqual({ foo: 'bar', test: 42 });
              expect(event.getExtendedPropertiesSchemas()).toEqual({});
              expect(event.getCurrentPhase()).toEqual('dependencies');
              expect(event.getNextPhases()).toEqual(['procedures', 'registration']);
              expect(event.getEnv()).toEqual('test');

              event.setExtendedPropertiesSchemas({ foo: z.string(), test: z.number() });
            },
          );

          phaseEndHandler.mockImplementationOnce((event: InstallationPhaseEndEvent) => {
            expect(event.getModuleName()).toEqual('test-module');
            expect(event.getModulePath()).toEqual(`${project.root}/node_modules/test-module`);
            expect(event.getPackageInfo()).toEqual(expect.objectContaining(packageInfo));
            expect(event.getManifest().installationProcedures).toEqual({ foo: 'bar', test: 42 });
            expect(event.getCurrentPhase()).toEqual('dependencies');
            expect(event.getNextPhases()).toEqual(['procedures', 'registration']);
            expect(event.getEnv()).toEqual('test');
          });

          await install('test-module');

          expect(phasesInitHandler).toHaveBeenCalledTimes(1);
          expect(phaseStartHandler).toHaveBeenCalledTimes(1);
          expect(schemaValidationHandler).toHaveBeenCalledTimes(1);
          expect(phaseEndHandler).toHaveBeenCalledTimes(1);
          expect(scripts()).toEqual([
            ['module1'],
            ['module2'],
            ['test-module', 'procedures,registration'],
          ]);
          expect(stderr.output).toEqual('');
        });

        it('should give the answer chosen beforehand to the scripts it starts, and force only the module itself', async () => {
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'module', dependencies: ['module1'] }),
          );

          await install('test-module', '--yes', '--force');
          await install('test-module', '--no');

          expect(scripts()).toEqual([
            ['module1', '--yes'],
            ['test-module', 'procedures,registration', '--yes', '--force'],
            ['module1', '--no'],
            ['test-module', 'procedures,registration', '--no'],
          ]);
        });

        it('should refuse a dependency that is neither registered nor a module of the project', async () => {
          for (const dependency of ['not-a-module', 'not-installed']) {
            project.write(
              'node_modules/test-module/package.json',
              manifest({ type: 'module', dependencies: ['module1', dependency] }),
            );

            await expect(install('test-module')).rejects.toThrow(
              `"${dependency}", which "test-module" depends on, is not an Alliage module of the project: add it first`,
            );
          }
          expect(scripts()).toEqual([]);
        });

        it('should accept a dependency that is registered without being a package', async () => {
          project.write('alliage-modules.json', {
            'app-module': { module: './src/app-module.js', deps: [] },
          });
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'module', dependencies: ['app-module'] }),
          );

          await install('test-module', 'dependencies');

          expect(scripts()).toEqual([['app-module']]);
        });

        it('should tell which dependencies of the manifest the package does not declare', async () => {
          project.write('local-module/package.json', manifest({ type: 'module', dependencies: [] }, 'local'));
          project.write('node_modules/test-module/package.json', {
            ...manifest({ type: 'module', dependencies: ['module1', 'module2', './local-module'] }),
            peerDependencies: { module2: '*' },
          });

          await install('test-module', 'dependencies');

          expect(stderr.output).toEqual(
            'The manifest of "test-module" depends on module1, which its package.json does not list in "dependencies" or "peerDependencies".\n',
          );
          expect(scripts()).toEqual([['module1'], ['module2'], ['./local-module']]);
        });

        it('should run the procedures one at a time, with what they returned the last time, then register what they return', async () => {
          project.write(
            'node_modules/test-module/package.json',
            manifest({
              type: 'module',
              dependencies: ['module1'],
              environments: ['development'],
              installationProcedures: { first: true },
            }),
          );
          project.write('alliage-modules.json', {
            'test-module': {
              module: 'test-module',
              deps: [],
              hash: 'outdated',
              procedures: { first: { previous: 'state' } },
            },
          });
          addProcedures(
            new DummyProcedure('first', { new: 'state' }),
            new DummyProcedure('second'),
          );

          schemaValidationHandler.mockImplementationOnce(
            (event: InstallationSchemaValidationEvent) => {
              expect(Object.keys(event.getExtendedPropertiesSchemas())).toEqual(['first', 'second']);
            },
          );

          await install('test-module', 'procedures,registration');

          const modulePath = `${project.root}/node_modules/test-module`;
          expect(DummyProcedure.calls).toEqual([
            ['proceed first', modulePath, { previous: 'state' }],
            ['proceed second', modulePath, undefined],
          ]);
          expect(scripts()).toEqual([['test-module', 'registration']]);
          // Nothing is registered by this phase
          expect(project.readJson('alliage-modules.json')['test-module'].hash).toEqual('outdated');

          await install('test-module', 'registration');

          const modules = {
            'test-module': {
              module: 'test-module',
              deps: ['module1'],
              envs: ['development'],
              hash: hash('0.0.1'),
              procedures: { first: { new: 'state' } },
            },
          };
          expect(project.readJson('alliage-modules.json')).toEqual(modules);
          expect(project.read('alliage-modules.json')).toEqual(JSON.stringify(modules, null, 2));
          expect(project.read('alliage-modules.d.ts')).toEqual(generateModulesTypes(modules));
          expect(scripts()).toHaveLength(1);
        });

        it('should keep what the procedures returned the last time when they are not run again', async () => {
          project.write('node_modules/test-module/package.json', manifest({ type: 'module', dependencies: [] }));
          project.write('alliage-modules.json', {
            'test-module': {
              module: 'test-module',
              deps: [],
              hash: 'outdated',
              procedures: { first: { previous: 'state' } },
            },
          });

          await install('test-module', 'registration');

          expect(project.readJson('alliage-modules.json')['test-module']).toEqual({
            module: 'test-module',
            deps: [],
            envs: [],
            hash: hash('0.0.1'),
            procedures: { first: { previous: 'state' } },
          });
        });

        it('should not run the procedures of a manifest that has none, nor register any state', async () => {
          project.write('node_modules/test-module/package.json', manifest({ type: 'module', dependencies: [] }));
          addProcedures(new DummyProcedure());

          await install('test-module', 'procedures');
          await install('test-module', 'registration');

          expect(DummyProcedure.calls).toEqual([]);
          expect(project.readJson('alliage-modules.json')['test-module']).toEqual({
            module: 'test-module',
            deps: [],
            envs: [],
            hash: hash('0.0.1'),
          });
        });

        it('should not register a compound', async () => {
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'compound', dependencies: [], installationProcedures: { dummy: true } }),
          );
          addProcedures(new DummyProcedure());

          await install('test-module', 'procedures');
          await install('test-module', 'registration');

          expect(DummyProcedure.calls).toHaveLength(1);
          expect(project.readJson('alliage-modules.json')).not.toHaveProperty('test-module');
          expect(project.exists('alliage-modules.d.ts')).toBe(false);
        });

        it('should let a phase added by another module go through', async () => {
          project.write('node_modules/test-module/package.json', manifest({ type: 'module', dependencies: [] }));
          phasesInitHandler.mockImplementationOnce((event: InstallationPhasesInitEvent) => {
            event.setAvailablePhases([...event.getAvailablePhases(), 'test-phase']);
          });

          await install('test-module', 'test-phase,registration');

          expect(phaseEndHandler).toHaveBeenCalledTimes(1);
          expect(scripts()).toEqual([['test-module', 'registration']]);
        });

        it('should not install a module whose version did not change, unless it is forced', async () => {
          project.write(
            'node_modules/module1/package.json',
            manifest({ type: 'module', dependencies: [] }, 'module1', '1.0.0'),
          );

          await install('module1');

          expect(phaseStartHandler).not.toHaveBeenCalled();
          expect(scripts()).toEqual([]);

          await install('module1', '--force');

          expect(phaseStartHandler).toHaveBeenCalledTimes(1);
          expect(scripts()).toEqual([['module1', 'procedures,registration', '--force']]);
        });

        it('should ignore a package that is not an Alliage module', async () => {
          await install('not-a-module');

          expect(phaseStartHandler).not.toHaveBeenCalled();
          expect(stderr.output).toEqual('');
        });

        it('should tell that a package can not be resolved, without failing', async () => {
          await install('not-installed');

          expect(phaseStartHandler).not.toHaveBeenCalled();
          expect(stderr.output).toEqual(
            '"not-installed" can\'t be resolved: nothing was installed.\n',
          );
        });

        it('should install a module given by its path', async () => {
          project.write('local-module/package.json', manifest({ type: 'module', dependencies: [] }, 'local'));

          await install('./local-module', 'registration');

          expect(project.readJson('alliage-modules.json').local).toEqual({
            module: './local-module',
            deps: [],
            envs: [],
            hash: hash('0.0.1'),
          });
        });

        it('should resolve a package the project does not see from its own location', async () => {
          // A dependency of this package, which a temporary project knows nothing about
          await install('@alliage/lifecycle', 'registration');

          expect(project.readJson('alliage-modules.json')['@alliage/lifecycle'].deps).toEqual([
            '@alliage/di',
          ]);
        });

        it('should refuse an invalid manifest', async () => {
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'module', dependencies: [], installationProcedures: { unknown: true } }),
          );

          await expect(install('test-module')).rejects.toThrow(ManifestValidationError);
          expect(scripts()).toEqual([]);
        });

        it('should refuse an unknown phase', async () => {
          await expect(install('test-module', 'dependencies,unknown')).rejects.toThrow(
            'Unknown installation phase: "unknown". Available phases: dependencies, procedures, registration',
          );
        });

        it('should refuse "--yes" and "--no" together', async () => {
          await expect(install('test-module', '--yes', '--no')).rejects.toThrow(
            '"--yes" and "--no" can\'t be used together',
          );
        });

        it('should give the procedures the answer chosen beforehand', async () => {
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'module', dependencies: [], installationProcedures: { dummy: true } }),
          );
          const answers: boolean[] = [];
          class AskingProcedure extends DummyProcedure {
            async proceed(_manifest: object, _path: string, context: InstallationProcedureContext) {
              answers.push(await context.confirm('Sure?'));
            }
          }
          addProcedures(new AskingProcedure());

          await install('test-module', 'procedures', '--yes');
          await install('test-module', 'procedures', '--no');
          // Without a terminal to ask
          await install('test-module', 'procedures');

          expect(answers).toEqual([true, false, false]);
          expect(stdout.output).toEqual(
            'Sure? yes\nSure? no\nSure? no (no terminal to ask: use --yes or --no)\n',
          );
        });
      });

      describe('installing every module of the project', () => {
        it('should install what the project depends on and what it registered, then write the types again', async () => {
          project.write('package.json', {
            name: 'app',
            dependencies: { 'test-module': '*', 'not-a-module': '*', 'not-installed': '*' },
            devDependencies: { module2: '*' },
          });
          project.write('node_modules/test-module/package.json', manifest({ type: 'module', dependencies: [] }));
          project.write('local-module/package.json', manifest({ type: 'module', dependencies: [] }, 'local'));
          const modules = {
            module1: { module: 'module1', deps: [] },
            local: { module: './local-module', deps: [] },
            // A module of the application, which is not a package
            app: { module: './src/app-module.js', deps: [] },
          };
          project.write('alliage-modules.json', modules);
          project.write('alliage-modules.d.ts', '// Edited');

          await install();
          await install('--yes', '--force');

          expect(scripts()).toEqual([
            ['test-module'],
            ['module2'],
            ['module1'],
            ['./local-module'],
            ['test-module', '--yes', '--force'],
            ['module2', '--yes', '--force'],
            ['module1', '--yes', '--force'],
            ['./local-module', '--yes', '--force'],
          ]);
          expect(project.read('alliage-modules.d.ts')).toEqual(generateModulesTypes(modules));
          expect(stderr.output).toEqual('');
        });
      });

      describe('checking', () => {
        const check = (...args: string[]) => install(...args, '--check');

        it('should say nothing when everything is installed', async () => {
          const modules = {
            module1: { module: 'module1', deps: [], hash: hash('1.0.0') },
            'test-module': { module: 'test-module', deps: ['module1'], hash: hash('0.0.1') },
          };
          project.write('alliage-modules.json', modules);
          project.write('alliage-modules.d.ts', generateModulesTypes(modules));
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'module', dependencies: ['module1'] }),
          );
          project.write('package.json', {
            name: 'app',
            dependencies: { 'test-module': '*', 'not-a-module': '*', 'not-installed': '*' },
          });

          await check();

          expect(stderr.output).toEqual('');
          expect(process.exitCode).toBeUndefined();
          expect(scripts()).toEqual([]);
        });

        it('should tell what is not installed, in the project and in what its modules depend on, and fail', async () => {
          project.write('package.json', {
            name: 'app',
            dependencies: { bundle: '*', 'test-module': '*', module1: '*' },
          });
          // A compound is not registered: its dependencies are what matters
          project.write(
            'node_modules/bundle/package.json',
            manifest({ type: 'compound', dependencies: ['module1', 'module2'] }, 'bundle'),
          );
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'module', dependencies: ['module2'] }),
          );
          // What is not a valid manifest is not installed either
          project.write('node_modules/broken/package.json', manifest({ type: 'module' }, 'broken'));
          project.write('alliage-modules.json', {
            module1: { module: 'module1', deps: [], hash: hash('1.0.0') },
            'test-module': { module: 'test-module', deps: [], hash: 'outdated' },
            broken: { module: 'broken', deps: [] },
          });

          await check();

          expect(stderr.output).toEqual(
            [
              'module2 is not installed',
              'test-module is installed in another version',
              'broken is installed in another version',
              './alliage-modules.d.ts is out of date',
              'Run "alliage-scripts install" to fix it.\n',
            ].join('\n'),
          );
          expect(process.exitCode).toEqual(1);
          // Nothing is changed
          expect(scripts()).toEqual([]);
          expect(project.exists('alliage-modules.d.ts')).toBe(false);
        });

        it('should only check the given module', async () => {
          const modules = { module1: { module: 'module1', deps: [], hash: hash('1.0.0') } };
          project.write('alliage-modules.json', modules);
          project.write('alliage-modules.d.ts', generateModulesTypes(modules));
          project.write('node_modules/test-module/package.json', manifest({ type: 'module', dependencies: [] }));

          await check('module1');

          expect(stderr.output).toEqual('');
          expect(process.exitCode).toBeUndefined();
        });
      });

      describe('removing a module', () => {
        const remove = (...args: string[]) => install(...args, '--remove');

        beforeEach(() => {
          project.write(
            'node_modules/test-module/package.json',
            manifest({ type: 'module', dependencies: ['module1'], installationProcedures: { first: true } }),
          );
          project.write('alliage-modules.json', {
            module1: { module: 'module1', deps: [], hash: hash('1.0.0') },
            'test-module': {
              module: 'test-module',
              deps: ['module1'],
              hash: hash('0.0.1'),
              procedures: { first: { previous: 'state' } },
            },
          });
        });

        it('should revert its procedures, the last one first, then remove its registration', async () => {
          addProcedures(new DummyProcedure('first'), new DummyProcedure('second'));
          schemaValidationHandler.mockImplementationOnce(
            (event: InstallationSchemaValidationEvent) => {
              expect(event.getModuleName()).toEqual('test-module');
              expect(event.getCurrentPhase()).toEqual('removal');
              expect(event.getNextPhases()).toEqual([]);
            },
          );

          await remove('test-module');

          const modulePath = `${project.root}/node_modules/test-module`;
          expect(DummyProcedure.calls).toEqual([
            ['revert second', modulePath, undefined],
            ['revert first', modulePath, { previous: 'state' }],
          ]);
          const modules = { module1: { module: 'module1', deps: [], hash: hash('1.0.0') } };
          expect(project.readJson('alliage-modules.json')).toEqual(modules);
          expect(project.read('alliage-modules.d.ts')).toEqual(generateModulesTypes(modules));
          expect(schemaValidationHandler).toHaveBeenCalledTimes(1);
          expect(uninstalledHandler).toHaveBeenCalledTimes(1);
          const [event]: [ModuleUninstalledEvent] = uninstalledHandler.mock.calls[0];
          expect(event.getModuleName()).toEqual('test-module');
          expect(event.getEnv()).toEqual('test');
          expect(scripts()).toEqual([]);
        });

        it('should refuse to remove a module that others depend on', async () => {
          addProcedures(new DummyProcedure('first'));

          await expect(remove('module1')).rejects.toThrow(
            '"module1" can\'t be removed, as long as what depends on it is installed: test-module',
          );
          expect(DummyProcedure.calls).toEqual([]);
          expect(project.readJson('alliage-modules.json')).toHaveProperty('module1');
        });

        it('should refuse an invalid manifest before reverting anything', async () => {
          addProcedures(new DummyProcedure());

          await expect(remove('test-module')).rejects.toThrow(ManifestValidationError);
          expect(DummyProcedure.calls).toEqual([]);
          expect(project.readJson('alliage-modules.json')).toHaveProperty('test-module');
        });

        it('should revert the procedures of a module that was never registered, as a compound', async () => {
          project.write(
            'node_modules/bundle/package.json',
            manifest({ type: 'compound', dependencies: ['module1'], installationProcedures: { first: true } }, 'bundle'),
          );
          addProcedures(new DummyProcedure('first'));
          const modules = project.read('alliage-modules.json');

          await remove('bundle');

          expect(DummyProcedure.calls).toEqual([
            ['revert first', `${project.root}/node_modules/bundle`, undefined],
          ]);
          expect(project.read('alliage-modules.json')).toEqual(modules);
          expect(project.exists('alliage-modules.d.ts')).toBe(false);
        });

        it('should not revert the procedures of a manifest that has none', async () => {
          project.write('node_modules/test-module/package.json', manifest({ type: 'module', dependencies: [] }));
          addProcedures(new DummyProcedure('first'));

          await remove('test-module');

          expect(DummyProcedure.calls).toEqual([]);
          expect(project.readJson('alliage-modules.json')).not.toHaveProperty('test-module');
        });

        it('should only remove the registration of a module that can not be resolved anymore', async () => {
          project.write('alliage-modules.json', {
            gone: { module: 'gone', deps: [], envs: ['production'] },
          });
          addProcedures(new DummyProcedure('first'));

          await remove('gone');

          expect(stderr.output).toEqual(
            '"gone" can\'t be resolved anymore: its registration is removed, what else its installation did is left as it is.\n',
          );
          expect(DummyProcedure.calls).toEqual([]);
          expect(project.readJson('alliage-modules.json')).toEqual({});
          expect(uninstalledHandler).toHaveBeenCalledTimes(1);
        });

        it('should refuse what is not an installed module', async () => {
          for (const moduleName of ['not-installed', 'not-a-module']) {
            await expect(remove(moduleName)).rejects.toThrow(
              `"${moduleName}" is not an installed module`,
            );
          }
          await expect(remove()).rejects.toThrow('"--remove" needs the module to remove');
        });
      });
    });
  });
});
