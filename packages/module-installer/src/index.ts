import path from 'path';
import { promises as fs } from 'fs';
import crypto from 'crypto';

import {
  InstallScript,
  Arguments,
  ArgumentsParser,
  CommandBuilder,
  ModulesDefinition,
} from '@alliage/framework';
import { defineService, instanceOf } from '@alliage/di';
import {
  AbstractLifeCycleAwareModule,
  INSTALL_EVENTS,
  LifeCycleInstallEvent,
  EventManager,
} from '@alliage/lifecycle';

import { validate, MODULE_TYPE } from './schemas/manifest.js';
import { FileCopyInstallationProcedure, PROCEDURE_NAME } from './installation-procedure/file-copy/index.js';
import { AbstractInstallationProcedure } from './installation-procedure/index.js';
import { INSTALLATION_PHASES } from './constants.js';
import { generateModulesTypes, MODULES_TYPES_PATH } from './modules-types.js';
import {
  InstallationPhasesInitEvent,
  InstallationSchemaValidationEvent,
  InstallationPhaseStartEvent,
  InstallationPhaseEndEvent,
} from './events.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const LOCAL_MODULE_PATTERN = /^\.{0,2}(\/.*)+$/;
const MODULES_DEFINITION_PATH = './alliage-modules.json';

const DEFAULT_PHASES = [
  INSTALLATION_PHASES.DEPENDENCIES,
  INSTALLATION_PHASES.PROCEDURES,
  INSTALLATION_PHASES.REGISTRATION,
];

type ModulesDefinitionWithHash = ModulesDefinition & {
  [key: string]: {
    hash: string;
  };
};

export default class ModuleInstallerModule extends AbstractLifeCycleAwareModule {
  provides = [
    defineService(PROCEDURE_NAME, FileCopyInstallationProcedure, [instanceOf(EventManager)]),
  ];

  constructor(
    private moduleImporter: NodeJS.Require = require,
    private moduleResolver: (moduleName: string) => string = require.resolve,
  ) {
    super();
  }

  getEventHandlers() {
    return {
      [INSTALL_EVENTS.INSTALL]: this.handleInstall,
    };
  }

  private runInstallationScript(
    moduleName: string,
    env: string,
    phases: INSTALLATION_PHASES[] = [],
  ) {
    const installScript = new InstallScript({ is_main_script: false });
    return installScript.execute(
      Arguments.create(
        { script: 'install', env },
        phases.length > 0 ? [moduleName, phases.join(',')] : [moduleName],
        '',
        Arguments.create({}, ['install', moduleName]),
      ),
      env,
    );
  }

  handleInstall = async (event: LifeCycleInstallEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    const phasesInitEvent = new InstallationPhasesInitEvent(
      DEFAULT_PHASES,
      DEFAULT_PHASES,
      event.getEnv(),
    );

    await eventManager.emit(phasesInitEvent.getType(), phasesInitEvent);

    const args = event.getArguments();

    const parsedArgs = await ArgumentsParser.parse(
      CommandBuilder.create()
        .setDescription('Install a module')
        .addArgument('moduleName', {
          describe: 'The module to install',
          type: 'string',
        })
        .addArgument('phases', {
          describe: 'Installation phases to run',
          default: phasesInitEvent.getDefaultPhases().join(','),
          type: 'string',
        }),
      args,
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

    let [currentPhase, ...nextPhases] = phases;

    let packageInfo;
    let moduleName: string;
    let modulePath: string;
    try {
      moduleName = parsedArgs.get('moduleName');
      const resolver = LOCAL_MODULE_PATTERN.test(moduleName) ? path.resolve : this.moduleResolver;
      const packageJsonPath = resolver(`${moduleName}/package.json`).toString();
      modulePath = path.dirname(packageJsonPath);

      packageInfo = this.moduleImporter(packageJsonPath);
    } catch (_e) {
      // Not a failure: a package that is not an Alliage module can be given too
      process.stderr.write(
        `"${parsedArgs.get('moduleName')}" can't be resolved: nothing was installed.\n`,
      );
      return;
    }

    const moduleHash = crypto.createHash('md5').update(packageInfo.version).digest('hex');

    const modules: ModulesDefinitionWithHash = this.moduleImporter(path.resolve(MODULES_DEFINITION_PATH));
    const moduleRegistration = modules[packageInfo.name];

    if (packageInfo.alliageManifest && moduleRegistration?.hash !== moduleHash) {
      const phaseStartEvent = new InstallationPhaseStartEvent(
        moduleName,
        modulePath,
        packageInfo,
        packageInfo.alliageManifest,
        currentPhase,
        nextPhases,
        event.getEnv(),
      );
      await eventManager.emit(phaseStartEvent.getType(), phaseStartEvent);
      const manifest = phaseStartEvent.getManifest();
      currentPhase = phaseStartEvent.getCurrentPhase() as INSTALLATION_PHASES;
      nextPhases = phaseStartEvent.getNextPhases() as INSTALLATION_PHASES[];

      let extendedPropertiesSchemas = {};
      const procedures = serviceContainer.getAllInstancesOf(AbstractInstallationProcedure);

      procedures.forEach((procedure: AbstractInstallationProcedure) => {
        extendedPropertiesSchemas = {
          ...extendedPropertiesSchemas,
          [procedure.getName()]: procedure.getParamsSchema(),
        };
      });

      const schemaValidationEvent = new InstallationSchemaValidationEvent(
        moduleName,
        currentPhase,
        nextPhases,
        manifest,
        extendedPropertiesSchemas,
        event.getEnv(),
      );
      await eventManager.emit(schemaValidationEvent.getType(), schemaValidationEvent);

      validate(moduleName, manifest, schemaValidationEvent.getExtendedPropertiesSchemas());

      switch (currentPhase) {
        case INSTALLATION_PHASES.DEPENDENCIES:
          for (const dep of manifest.dependencies) {
            await this.runInstallationScript(dep, event.getEnv());
          }
          break;
        case INSTALLATION_PHASES.PROCEDURES:
          if (manifest.installationProcedures) {
            await Promise.all(
              procedures.map((procedure) => procedure.proceed(manifest, modulePath)),
            );
          }
          break;
        case INSTALLATION_PHASES.REGISTRATION:
          if (manifest.type === MODULE_TYPE.MODULE) {
            modules[packageInfo.name] = {
              module: moduleName,
              deps: manifest.dependencies,
              envs: manifest.environments || [],
              hash: moduleHash,
            };
            await fs.writeFile(MODULES_DEFINITION_PATH, JSON.stringify(modules, null, 2));
            await fs.writeFile(MODULES_TYPES_PATH, generateModulesTypes(modules));
          }
          break;

        // no default
      }

      await eventManager.emit(
        ...InstallationPhaseEndEvent.getParams(
          moduleName,
          modulePath,
          packageInfo,
          manifest,
          currentPhase,
          nextPhases,
          event.getEnv(),
        ),
      );

      if (nextPhases.length > 0) {
        await this.runInstallationScript(moduleName, event.getEnv(), nextPhases);
      }
    }
  };
}

export * from './events.js';
export * from './constants.js';
export * from './modules-types.js';
export * from './installation-procedure/index.js';
export * from './schemas/index.js';
