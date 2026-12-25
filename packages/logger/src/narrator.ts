import { ConfigPostFileLoadEvent, ConfigPostLoadEvent } from '@alliage/config-loader';
import { INITIALIZATION_CONTEXT } from '@alliage/framework';
import {
  on,
  PostBuildEvent,
  PostInstallEvent,
  PostRunEvent,
  PreBuildEvent,
  PreInitEvent,
  PreInstallEvent,
  PreRunEvent,
} from '@alliage/lifecycle';
import {
  FileCopyAfterCopyFileEvent,
  InstallationPhaseEndEvent,
  InstallationPhaseStartEvent,
  ModuleUninstalledEvent,
} from '@alliage/module-installer';

import { LoggerFactory } from './logger-factory.js';

/**
 * Tells what the modules this one depends on are doing, from their events:
 * they are loaded before it and cannot log by themselves
 */
export class Narrator {
  private loggers!: LoggerFactory;

  private script = '';

  private startedAt = 0;

  private milestone: 'info' | 'debug' = 'info';

  start(loggers: LoggerFactory, event: PreInitEvent) {
    this.loggers = loggers;
    this.script = event.getContext().toLowerCase();
    this.startedAt = Date.now();
    // An installation starts a script for every phase and dependency of the module: the
    // steps of each one are details there
    this.milestone = event.getContext() === INITIALIZATION_CONTEXT.INSTALL ? 'debug' : 'info';

    this.loggers.getLogger('lifecycle')[this.milestone]('Script starting', {
      script: this.script,
      environment: event.getEnv(),
    });
  }

  getEventHandlers() {
    return [
      // The first event after the initialization: PostInitEvent is still part of it for the
      // modules loaded after this one
      on(PreInstallEvent, this.handleInitialized),
      on(PreBuildEvent, this.handleInitialized),
      on(PreRunEvent, this.handleInitialized),
      on(PostInstallEvent, this.handleScriptDone),
      on(PostBuildEvent, this.handleScriptDone),
      on(PostRunEvent, this.handleScriptDone),
      on(ConfigPostFileLoadEvent, this.handleConfigFileLoaded),
      on(ConfigPostLoadEvent, this.handleConfigLoaded),
      on(InstallationPhaseStartEvent, this.handleInstallationPhaseStart),
      on(InstallationPhaseEndEvent, this.handleInstallationPhaseEnd),
      on(FileCopyAfterCopyFileEvent, this.handleFileCopied),
      on(ModuleUninstalledEvent, this.handleModuleUninstalled),
    ];
  }

  private handleInitialized = () => {
    this.loggers.getLogger('lifecycle').debug('Initialization done', {
      script: this.script,
      durationMs: Date.now() - this.startedAt,
    });
  };

  private handleScriptDone = () => {
    this.loggers.getLogger('lifecycle')[this.milestone]('Script done', {
      script: this.script,
      durationMs: Date.now() - this.startedAt,
    });
  };

  // The content of a configuration is never logged: it is where the secrets are
  private handleConfigFileLoaded = (event: ConfigPostFileLoadEvent) => {
    this.loggers.getLogger('config-loader').debug('Configuration file loaded', {
      name: event.getFileName(),
      path: event.getFilePath(),
    });
  };

  private handleConfigLoaded = (event: ConfigPostLoadEvent) => {
    this.loggers.getLogger('config-loader')[this.milestone]('Configuration loaded', {
      files: event.getConfigs().length,
    });
  };

  private handleInstallationPhaseStart = (event: InstallationPhaseStartEvent) => {
    this.loggers.getLogger('module-installer').debug('Installation phase starting', {
      module: event.getModuleName(),
      phase: event.getCurrentPhase(),
    });
  };

  private handleInstallationPhaseEnd = (event: InstallationPhaseEndEvent) => {
    const logger = this.loggers.getLogger('module-installer');
    logger.debug('Installation phase done', {
      module: event.getModuleName(),
      phase: event.getCurrentPhase(),
    });
    if (event.getNextPhases().length === 0) {
      logger.info('Module installed', {
        module: event.getModuleName(),
        version: event.getPackageInfo().version,
      });
    }
  };

  private handleFileCopied = (event: FileCopyAfterCopyFileEvent) => {
    this.loggers.getLogger('module-installer').debug('File copied', {
      source: event.getSourceFile(),
      destination: event.getDestination(),
    });
  };

  private handleModuleUninstalled = (event: ModuleUninstalledEvent) => {
    this.loggers.getLogger('module-installer').info('Module uninstalled', {
      module: event.getModuleName(),
    });
  };
}
