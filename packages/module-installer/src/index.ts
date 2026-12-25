import { promises as fs } from 'fs';

import { InstallScript, Arguments, ArgumentsParser, CommandBuilder } from '@alliage/framework';
import { defineService, instanceOf } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager, InstallEvent, on } from '@alliage/lifecycle';

import { validate, Manifest, MODULE_TYPE } from './schemas/manifest.js';
import {
  AbstractInstallationProcedure,
  FileCopyInstallationProcedure,
  PROCEDURE_NAME,
  YamlMergeInstallationProcedure,
  YAML_MERGE_PROCEDURE_NAME,
  MessageInstallationProcedure,
  MESSAGE_PROCEDURE_NAME,
} from './installation-procedure/index.js';
import { INSTALLATION_PHASES, REMOVAL_PHASE } from './constants.js';
import { generateModulesTypes, MODULES_TYPES_PATH } from './modules-types.js';
import { Confirm, createConfirm } from './confirm.js';
import {
  LOCAL_MODULE_PATTERN,
  MODULES_DEFINITION_PATH,
  ModuleRegistrations,
  PackageInfo,
  md5,
  readJson,
  readModules,
  readPackage,
} from './project.js';
import {
  InstallationPhasesInitEvent,
  InstallationSchemaValidationEvent,
  InstallationPhaseStartEvent,
  InstallationPhaseEndEvent,
  ModuleUninstalledEvent,
} from './events.js';

const DEFAULT_PHASES = [
  INSTALLATION_PHASES.DEPENDENCIES,
  INSTALLATION_PHASES.PROCEDURES,
  INSTALLATION_PHASES.REGISTRATION,
];

// The procedures of a module and its registration are two phases, so two nested scripts of the
// same process: what the procedures returned waits here for the registration that stores it
const proceduresStates = new Map<string, Record<string, unknown>>();

/** What every step of an installation needs */
interface Installation {
  env: string;
  eventManager: EventManager;
  procedures: AbstractInstallationProcedure[];
  confirm: Confirm;
  /** The answer given beforehand (`--yes` or `--no`), for the scripts started from this one */
  flags: string[];
}

export default class ModuleInstallerModule extends AbstractLifeCycleAwareModule {
  provides = [
    defineService(PROCEDURE_NAME, FileCopyInstallationProcedure, [instanceOf(EventManager)]),
    defineService(YAML_MERGE_PROCEDURE_NAME, YamlMergeInstallationProcedure, []),
    defineService(MESSAGE_PROCEDURE_NAME, MessageInstallationProcedure, []),
  ];

  getEventHandlers() {
    return [on(InstallEvent, this.handleInstall)];
  }

  private runInstallationScript(moduleName: string, env: string, args: string[]) {
    const installScript = new InstallScript({ is_main_script: false });
    return installScript.execute(
      Arguments.create(
        { script: 'install', env },
        [moduleName, ...args],
        '',
        Arguments.create({}, ['install', moduleName]),
      ),
      env,
    );
  }

  private async writeModules(modules: ModuleRegistrations) {
    await fs.writeFile(MODULES_DEFINITION_PATH, JSON.stringify(modules, null, 2));
    await fs.writeFile(MODULES_TYPES_PATH, generateModulesTypes(modules));
  }

  /**
   * Everything of the project that may be an Alliage module: the packages it depends on, and
   * what it registered (a module installed for another one, or by its path)
   */
  private async getProjectPackages(modules: ModuleRegistrations) {
    const { dependencies, devDependencies } = await readJson<PackageInfo>('./package.json');
    return [
      ...new Set([
        ...Object.keys({ ...dependencies, ...devDependencies }),
        ...Object.values(modules).map(({ module }) => module),
      ]),
    ];
  }

  private async validateManifest(
    { eventManager, procedures, env }: Installation,
    moduleName: string,
    manifest: Manifest,
    currentPhase: string,
    nextPhases: string[],
  ) {
    const schemaValidationEvent = await eventManager.emit(
      new InstallationSchemaValidationEvent({
        moduleName,
        currentPhase,
        nextPhases,
        manifest,
        extendedPropertiesSchemas: Object.fromEntries(
          procedures.map((procedure) => [procedure.getName(), procedure.getParamsSchema()]),
        ),
        env,
      }),
    );

    validate(moduleName, manifest, schemaValidationEvent.getExtendedPropertiesSchemas());
  }

  handleInstall = async (event: InstallEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);
    const env = event.getEnv();

    const phasesInitEvent = await eventManager.emit(
      new InstallationPhasesInitEvent({
        availablePhases: DEFAULT_PHASES,
        defaultPhases: DEFAULT_PHASES,
        env,
      }),
    );

    const parsedArgs = await ArgumentsParser.parse(
      CommandBuilder.create()
        .setDescription('Install a module, or every module of the project when none is given')
        .addArgument('moduleName', {
          describe: 'The module to install',
          type: 'string',
          default: '',
        })
        .addArgument('phases', {
          describe: 'Installation phases to run',
          default: phasesInitEvent.getDefaultPhases().join(','),
          type: 'string',
        })
        .addOption('check', {
          describe: 'Change nothing: tell what is not installed, and fail if anything is',
          type: 'boolean',
          default: false,
        })
        .addOption('force', {
          describe: 'Install again a module whose version did not change',
          type: 'boolean',
          default: false,
        })
        .addOption('remove', {
          describe: 'Remove the module instead of installing it',
          type: 'boolean',
          default: false,
        })
        .addOption('yes', {
          describe: 'Accept every overwriting or removal of something that was modified',
          type: 'boolean',
          default: false,
        })
        .addOption('no', {
          describe: 'Refuse every overwriting or removal of something that was modified',
          type: 'boolean',
          default: false,
        }),
      event.getArguments(),
    );

    const availablePhases = phasesInitEvent.getAvailablePhases();
    const phases = <INSTALLATION_PHASES[]>parsedArgs.get('phases').split(',');

    phases.forEach((phase) => {
      if (!availablePhases.includes(phase)) {
        throw new Error(
          `Unknown installation phase: "${phase}". Available phases: ${availablePhases.join(', ')}`,
        );
      }
    });

    const yes = parsedArgs.get<boolean>('yes');
    const no = parsedArgs.get<boolean>('no');
    if (yes && no) {
      throw new Error('"--yes" and "--no" can\'t be used together');
    }

    const moduleName = parsedArgs.get('moduleName');
    const force = parsedArgs.get<boolean>('force');
    const installation: Installation = {
      env,
      eventManager,
      procedures: serviceContainer.getAllInstancesOf(AbstractInstallationProcedure),
      confirm: createConfirm(yes || no ? yes : undefined),
      flags: [...(yes ? ['--yes'] : []), ...(no ? ['--no'] : [])],
    };

    if (parsedArgs.get<boolean>('check')) {
      await this.check(moduleName);
    } else if (parsedArgs.get<boolean>('remove')) {
      await this.uninstall(installation, moduleName);
    } else if (moduleName) {
      await this.install(installation, moduleName, phases, force);
    } else {
      await this.installAll(installation, force);
    }
  };

  /**
   * Tells what `install` would have to do for a module (or for the whole project), and its
   * dependencies, without doing it
   */
  private async check(moduleName: string) {
    const modules = await readModules();
    const problems: string[] = [];
    const visited = new Set<string>();

    const visit = async (target: string) => {
      const pkg = visited.has(target) ? undefined : await readPackage(target);
      visited.add(target);
      // Not validated: whatever a manifest holds, it is not installed as long as it is invalid
      const manifest = pkg?.packageInfo.alliageManifest as Partial<Manifest> | undefined;
      if (pkg && manifest) {
        for (const dependency of manifest.dependencies ?? []) {
          await visit(dependency);
        }
        const registration = modules[pkg.packageInfo.name];
        if (
          manifest.type === MODULE_TYPE.MODULE &&
          registration?.hash !== md5(pkg.packageInfo.version)
        ) {
          problems.push(
            `${pkg.packageInfo.name} is ${registration ? 'installed in another version' : 'not installed'}`,
          );
        }
      }
    };
    for (const target of moduleName ? [moduleName] : await this.getProjectPackages(modules)) {
      await visit(target);
    }

    const types = await fs.readFile(MODULES_TYPES_PATH, 'utf8').catch(() => undefined);
    if (types !== generateModulesTypes(modules)) {
      problems.push(`${MODULES_TYPES_PATH} is out of date`);
    }

    if (problems.length > 0) {
      process.stderr.write(`${problems.join('\n')}\nRun "alliage-scripts install" to fix it.\n`);
      process.exitCode = 1;
    }
  }

  /** Installs every module of the project that is not, or not in its current version */
  private async installAll({ env, flags }: Installation, force: boolean) {
    for (const target of await this.getProjectPackages(await readModules())) {
      if ((await readPackage(target))?.packageInfo.alliageManifest) {
        await this.runInstallationScript(target, env, [...flags, ...(force ? ['--force'] : [])]);
      }
    }
    // Only rewritten when a module is registered: it may have been edited, or never generated
    await this.writeModules(await readModules());
  }

  /**
   * Undoes an installation: what the procedures of the module did, then its registration. The
   * modules it depends on stay: others may need them, and they are removed the same way.
   */
  private async uninstall(installation: Installation, moduleName: string) {
    const { eventManager, procedures, env, confirm } = installation;
    if (!moduleName) {
      throw new Error('"--remove" needs the module to remove');
    }
    const pkg = await readPackage(moduleName);
    const modules = await readModules();
    const name = pkg?.packageInfo.name ?? moduleName;
    const registration = modules[name];
    if (!pkg?.packageInfo.alliageManifest && !registration) {
      throw new Error(`"${moduleName}" is not an installed module`);
    }

    const dependents = Object.keys(modules).filter((key) => modules[key].deps.includes(name));
    if (dependents.length > 0) {
      throw new Error(
        `"${name}" can't be removed, as long as what depends on it is installed: ${dependents.join(', ')}`,
      );
    }

    if (pkg?.packageInfo.alliageManifest) {
      const manifest = pkg.packageInfo.alliageManifest as Manifest;
      await this.validateManifest(installation, moduleName, manifest, REMOVAL_PHASE, []);
      if (manifest.installationProcedures) {
        // The other way round, and one at a time: a procedure may have a question to ask
        for (const procedure of [...procedures].reverse()) {
          await procedure.revert(manifest, pkg.modulePath, {
            state: registration?.procedures?.[procedure.getName()],
            confirm,
          });
        }
      }
    } else {
      process.stderr.write(
        `"${moduleName}" can't be resolved anymore: its registration is removed, what else its installation did is left as it is.\n`,
      );
    }

    if (registration) {
      delete modules[name];
      await this.writeModules(modules);
    }
    await eventManager.emit(new ModuleUninstalledEvent({ moduleName: name, env }));
  }

  private async install(
    installation: Installation,
    moduleName: string,
    phases: INSTALLATION_PHASES[],
    force: boolean,
  ) {
    const { eventManager, procedures, env, confirm, flags } = installation;
    let [currentPhase, ...nextPhases] = phases;

    const pkg = await readPackage(moduleName);
    if (!pkg) {
      // Not a failure: a package that is not an Alliage module can be given too
      process.stderr.write(`"${moduleName}" can't be resolved: nothing was installed.\n`);
      return;
    }
    const { modulePath, packageInfo } = pkg;

    const moduleHash = md5(packageInfo.version);
    const modules = await readModules();
    const moduleRegistration = modules[packageInfo.name];

    if (packageInfo.alliageManifest && (force || moduleRegistration?.hash !== moduleHash)) {
      const phaseStartEvent = await eventManager.emit(
        new InstallationPhaseStartEvent({
          moduleName,
          modulePath,
          packageInfo,
          manifest: packageInfo.alliageManifest as Manifest,
          currentPhase,
          nextPhases,
          env,
        }),
      );
      const manifest = phaseStartEvent.getManifest();
      currentPhase = phaseStartEvent.getCurrentPhase() as INSTALLATION_PHASES;
      nextPhases = phaseStartEvent.getNextPhases() as INSTALLATION_PHASES[];

      await this.validateManifest(installation, moduleName, manifest, currentPhase, nextPhases);

      switch (currentPhase) {
        case INSTALLATION_PHASES.DEPENDENCIES: {
          // Checked before any of them is installed: the registration would name a module the
          // kernel can't load
          for (const dependency of manifest.dependencies) {
            if (
              !modules[dependency] &&
              !(await readPackage(dependency))?.packageInfo.alliageManifest
            ) {
              throw new Error(
                `"${dependency}", which "${packageInfo.name}" depends on, is not an Alliage module of the project: add it first`,
              );
            }
          }
          const declared = { ...packageInfo.dependencies, ...packageInfo.peerDependencies };
          const undeclared = manifest.dependencies.filter(
            (dependency) => !LOCAL_MODULE_PATTERN.test(dependency) && !(dependency in declared),
          );
          if (undeclared.length > 0) {
            process.stderr.write(
              `The manifest of "${packageInfo.name}" depends on ${undeclared.join(', ')}, which its package.json does not list in "dependencies" or "peerDependencies".\n`,
            );
          }
          for (const dependency of manifest.dependencies) {
            await this.runInstallationScript(dependency, env, flags);
          }
          break;
        }
        case INSTALLATION_PHASES.PROCEDURES:
          if (manifest.installationProcedures) {
            const states: Record<string, unknown> = {};
            // One at a time: a procedure may have a question to ask
            for (const procedure of procedures) {
              const state = await procedure.proceed(manifest, modulePath, {
                state: moduleRegistration?.procedures?.[procedure.getName()],
                confirm,
              });
              if (state !== undefined) {
                states[procedure.getName()] = state;
              }
            }
            proceduresStates.set(packageInfo.name, states);
          }
          break;
        case INSTALLATION_PHASES.REGISTRATION:
          if (manifest.type === MODULE_TYPE.MODULE) {
            // Those of the previous installation when the procedures were not run again
            const states = proceduresStates.get(packageInfo.name) ?? moduleRegistration?.procedures;
            proceduresStates.delete(packageInfo.name);
            modules[packageInfo.name] = {
              module: moduleName,
              deps: manifest.dependencies,
              envs: manifest.environments || [],
              hash: moduleHash,
              ...(states && Object.keys(states).length > 0 && { procedures: states }),
            };
            await this.writeModules(modules);
          }
          break;

        // no default
      }

      await eventManager.emit(
        new InstallationPhaseEndEvent({
          moduleName,
          modulePath,
          packageInfo,
          manifest,
          currentPhase,
          nextPhases,
          env,
        }),
      );

      if (nextPhases.length > 0) {
        await this.runInstallationScript(moduleName, env, [
          nextPhases.join(','),
          ...flags,
          ...(force ? ['--force'] : []),
        ]);
      }
    }
  }
}

export * from './events.js';
export * from './constants.js';
export * from './modules-types.js';
export type { Confirm } from './confirm.js';
export * from './installation-procedure/index.js';
export * from './schemas/index.js';
