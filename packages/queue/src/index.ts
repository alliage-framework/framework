import { ServiceContainer, allInstancesOf, defineService, instanceOf, parameter } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager, PostInitEvent, on } from '@alliage/lifecycle';
import { LoggerFactory, logger } from '@alliage/logger';
import { PostTerminateEvent } from '@alliage/process-manager';

import { AbstractQueueAdapter, MemoryQueueAdapter } from './adapter/index.js';
import { config } from './config.js';
import { WorkProcess } from './process/work-process.js';
import { AbstractJobProcessor } from './processor.js';
import { QueueManager } from './queue.js';
import { QueueWorker } from './worker.js';

const SCOPE = 'queue';

export default class QueueModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('queue_memory_adapter', MemoryQueueAdapter),
    defineService('queue_manager', QueueManager, [
      parameter(config),
      allInstancesOf(AbstractQueueAdapter),
      instanceOf(EventManager),
      logger(SCOPE),
    ]),
    defineService('queue_worker', QueueWorker, [
      instanceOf(QueueManager),
      allInstancesOf(AbstractJobProcessor),
      instanceOf(EventManager),
      logger(SCOPE),
      // For what is logged about each job
      instanceOf(LoggerFactory),
    ]),
    defineService('queue_work_process', WorkProcess, [instanceOf(QueueWorker)]),
  ];

  private serviceContainer!: ServiceContainer;

  getEventHandlers() {
    return [
      on(PostInitEvent, this.handlePostInit),
      on(PostTerminateEvent, this.handlePostTerminate),
    ];
  }

  handlePostInit = (event: PostInitEvent) => {
    this.serviceContainer = event.getServiceContainer();
  };

  /**
   * Whatever the process that ends, a web server that sent jobs or a worker: the jobs in
   * progress are finished and the connections of the adapter released
   */
  handlePostTerminate = () => this.serviceContainer.getInstanceOf(QueueManager).close();
}

export * from './adapter/index.js';
export * from './config.js';
export * from './decorations.js';
export * from './definition.js';
export * from './dependencies.js';
export * from './errors.js';
export * from './events.js';
export * from './job.js';
export * from './process/work-process.js';
export * from './processor.js';
export * from './queue.js';
export * from './worker.js';
