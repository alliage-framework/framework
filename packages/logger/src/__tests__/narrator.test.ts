import { ConfigPostFileLoadEvent, ConfigPostLoadEvent } from '@alliage/config-loader';
import { ServiceContainer } from '@alliage/di';
import { Arguments, INITIALIZATION_CONTEXT } from '@alliage/framework';
import {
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
  ModuleUninstalledEvent,
  InstallationPhaseStartEvent,
} from '@alliage/module-installer';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { LoggerFactory } from '../logger-factory';
import { Narrator } from '../narrator';

describe('logger/narrator', () => {
  let narrator: Narrator;
  let loggers: LoggerFactory;
  let log: ReturnType<typeof vi.fn>;
  // The listeners, by the name of the event they are bound to
  let handlers: Record<string, (event?: any) => void>;
  const start = (context = INITIALIZATION_CONTEXT.RUN) =>
    narrator.start(
      loggers,
      new PreInitEvent({
        serviceContainer: new ServiceContainer(),
        arguments: Arguments.create(),
        env: 'production',
        context,
      }),
    );

  beforeEach(() => {
    vi.useFakeTimers();
    narrator = new Narrator();
    loggers = new LoggerFactory();
    log = vi.spyOn(loggers, 'log') as any;
    handlers = Object.fromEntries(
      narrator.getEventHandlers().map(({ type, listener }) => [type, listener as any]),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should listen to the events of the modules that cannot log by themselves', () => {
    expect(narrator.getEventHandlers().map(({ type }) => type)).toEqual([
      PreInstallEvent.type,
      PreBuildEvent.type,
      PreRunEvent.type,
      PostInstallEvent.type,
      PostBuildEvent.type,
      PostRunEvent.type,
      ConfigPostFileLoadEvent.type,
      ConfigPostLoadEvent.type,
      InstallationPhaseStartEvent.type,
      InstallationPhaseEndEvent.type,
      FileCopyAfterCopyFileEvent.type,
      ModuleUninstalledEvent.type,
    ]);
  });

  describe('lifecycle', () => {
    it.each([
      [INITIALIZATION_CONTEXT.RUN, 'run', PreRunEvent.type, PostRunEvent.type],
      [INITIALIZATION_CONTEXT.BUILD, 'build', PreBuildEvent.type, PostBuildEvent.type],
    ])(
      'should tell when a "%s" script starts, is initialized and is done',
      (context, script, pre, post) => {
        start(context);
        vi.advanceTimersByTime(20);
        handlers[pre]();
        vi.advanceTimersByTime(30);
        handlers[post]();

        expect(log.mock.calls).toEqual([
          [
            'info',
            'lifecycle',
            'Script starting',
            undefined,
            { script, environment: 'production' },
          ],
          ['debug', 'lifecycle', 'Initialization done', undefined, { script, durationMs: 20 }],
          ['info', 'lifecycle', 'Script done', undefined, { script, durationMs: 50 }],
        ]);
      },
    );

    it('should tell the scripts of an installation as details', () => {
      start(INITIALIZATION_CONTEXT.INSTALL);
      handlers[PreInstallEvent.type]();
      handlers[PostInstallEvent.type]();

      expect(log.mock.calls).toEqual([
        [
          'debug',
          'lifecycle',
          'Script starting',
          undefined,
          { script: 'install', environment: 'production' },
        ],
        [
          'debug',
          'lifecycle',
          'Initialization done',
          undefined,
          { script: 'install', durationMs: 0 },
        ],
        ['debug', 'lifecycle', 'Script done', undefined, { script: 'install', durationMs: 0 }],
      ]);
    });
  });

  describe('config-loader', () => {
    it('should tell which files are loaded, never what they hold', () => {
      start();
      log.mockClear();
      handlers[ConfigPostFileLoadEvent.type](
        new ConfigPostFileLoadEvent({
          fileName: 'webserver',
          filePath: '/app/config/webserver.yaml',
        }),
      );
      handlers[ConfigPostLoadEvent.type](
        new ConfigPostLoadEvent({
          configs: [
            { fileName: 'webserver', validator: vi.fn() },
            { fileName: 'logger', validator: vi.fn() },
          ],
        }),
      );

      expect(log.mock.calls).toEqual([
        [
          'debug',
          'config-loader',
          'Configuration file loaded',
          undefined,
          { name: 'webserver', path: '/app/config/webserver.yaml' },
        ],
        ['info', 'config-loader', 'Configuration loaded', undefined, { files: 2 }],
      ]);
    });

    it('should tell the end of the loading as a detail during an installation', () => {
      start(INITIALIZATION_CONTEXT.INSTALL);
      log.mockClear();
      handlers[ConfigPostLoadEvent.type](new ConfigPostLoadEvent({ configs: [] }));

      expect(log.mock.calls).toEqual([
        ['debug', 'config-loader', 'Configuration loaded', undefined, { files: 0 }],
      ]);
    });
  });

  describe('module-installer', () => {
    const phase = (
      Event: typeof InstallationPhaseStartEvent | typeof InstallationPhaseEndEvent,
      currentPhase: string,
      nextPhases: string[],
    ) =>
      new Event({
        moduleName: '@alliage/webserver',
        modulePath: '/app/node_modules/@alliage/webserver',
        packageInfo: { version: '1.2.3' },
        manifest: { type: 'module', dependencies: [] } as any,
        currentPhase,
        nextPhases,
        env: 'development',
      });
    const fields = (currentPhase: string) => ({
      module: '@alliage/webserver',
      phase: currentPhase,
    });

    beforeEach(() => {
      start(INITIALIZATION_CONTEXT.INSTALL);
      log.mockClear();
    });

    it('should tell the phases of an installation', () => {
      handlers[InstallationPhaseStartEvent.type](
        phase(InstallationPhaseStartEvent, 'procedures', ['registration']),
      );
      handlers[InstallationPhaseEndEvent.type](
        phase(InstallationPhaseEndEvent, 'procedures', ['registration']),
      );

      expect(log.mock.calls).toEqual([
        [
          'debug',
          'module-installer',
          'Installation phase starting',
          undefined,
          fields('procedures'),
        ],
        ['debug', 'module-installer', 'Installation phase done', undefined, fields('procedures')],
      ]);
    });

    it('should tell that a module is installed once its last phase is done', () => {
      handlers[InstallationPhaseEndEvent.type](
        phase(InstallationPhaseEndEvent, 'registration', []),
      );

      expect(log.mock.calls).toEqual([
        ['debug', 'module-installer', 'Installation phase done', undefined, fields('registration')],
        [
          'info',
          'module-installer',
          'Module installed',
          undefined,
          { module: '@alliage/webserver', version: '1.2.3' },
        ],
      ]);
    });

    it('should tell which files are copied', () => {
      handlers[FileCopyAfterCopyFileEvent.type](
        new FileCopyAfterCopyFileEvent({
          modulePath: '/app/node_modules/@alliage/webserver',
          sourceFile: 'base-files/config.yaml',
          destination: 'config/webserver.yaml',
        }),
      );

      expect(log.mock.calls).toEqual([
        [
          'debug',
          'module-installer',
          'File copied',
          undefined,
          { source: 'base-files/config.yaml', destination: 'config/webserver.yaml' },
        ],
      ]);
    });

    it('should tell that a module is uninstalled', () => {
      handlers[ModuleUninstalledEvent.type](
        new ModuleUninstalledEvent({ moduleName: '@alliage/webserver', env: 'development' }),
      );

      expect(log.mock.calls).toEqual([
        ['info', 'module-installer', 'Module uninstalled', undefined, { module: '@alliage/webserver' }],
      ]);
    });
  });
});
