import {
  AbstractModule,
  Arguments,
  PrimitiveContainer,
  INITIALIZATION_CONTEXT,
} from '@alliage/framework';

import { defineService, ServiceContainer } from '@alliage/di';

import {
  LifeCycleEventPayload,
  PreInitEvent,
  InitEvent,
  PostInitEvent,
  PreInstallEvent,
  InstallEvent,
  PostInstallEvent,
  PreBuildEvent,
  BuildEvent,
  PostBuildEvent,
  PreRunEvent,
  RunEvent,
  PostRunEvent,
} from './events.js';
import { EventManager } from './event-manager.js';

export default class LifecyleModule extends AbstractModule {
  // Built by the module itself (see the constructor): the definition gives the service its
  // name and its type, the instance is added as is
  provides = [defineService('event_manager', EventManager)];

  private eventManager: EventManager;

  private serviceContainer!: ServiceContainer;

  public constructor() {
    super();
    this.eventManager = new EventManager();
  }

  public getKernelEventHandlers() {
    return {
      init: this.onInit,
      install: this.onInstall,
      build: this.onBuild,
      run: this.onRun,
    };
  }

  onInit = async (_args: Arguments, _env: string, container: PrimitiveContainer) => {
    this.serviceContainer = container.get<ServiceContainer>('service_container');
    this.serviceContainer.addService(this.provides[0].name, this.eventManager);
  };

  private async emitInitEvents(context: INITIALIZATION_CONTEXT, payload: LifeCycleEventPayload) {
    await this.eventManager.emit(new PreInitEvent({ ...payload, context }));
    await this.eventManager.emit(new InitEvent({ ...payload, context }));
    await this.eventManager.emit(new PostInitEvent({ ...payload, context }));
    this.serviceContainer.freeze();
  }

  private buildEventPayload(args: Arguments, env: string) {
    return {
      serviceContainer: this.serviceContainer,
      arguments: args,
      env,
    };
  }

  onInstall = async (args: Arguments, env: string) => {
    const payload = this.buildEventPayload(args, env);
    await this.emitInitEvents(INITIALIZATION_CONTEXT.INSTALL, payload);

    await this.eventManager.emit(new PreInstallEvent(payload));
    await this.eventManager.emit(new InstallEvent(payload));
    await this.eventManager.emit(new PostInstallEvent(payload));
  };

  onBuild = async (args: Arguments, env: string) => {
    const payload = this.buildEventPayload(args, env);
    await this.emitInitEvents(INITIALIZATION_CONTEXT.BUILD, payload);

    await this.eventManager.emit(new PreBuildEvent(payload));
    await this.eventManager.emit(new BuildEvent(payload));
    await this.eventManager.emit(new PostBuildEvent(payload));
  };

  onRun = async (args: Arguments, env: string) => {
    const payload = this.buildEventPayload(args, env);
    await this.emitInitEvents(INITIALIZATION_CONTEXT.RUN, payload);

    await this.eventManager.emit(new PreRunEvent(payload));
    await this.eventManager.emit(new RunEvent(payload));
    await this.eventManager.emit(new PostRunEvent(payload));
  };
}

export * from './module.js';
export * from './event-manager.js';
export * from './events.js';
