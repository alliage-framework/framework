import { ServiceContainer } from '@alliage/di';
import { EventManager, PostInitEvent } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import { AbstractProcess } from '@alliage/process-manager';
import { describe, it, expect, vi } from 'vitest';

import { AbstractQueueAdapter, MemoryQueueAdapter } from '../adapter';
import { config } from '../config';
import { Process } from '../decorations';
import { WorkProcess } from '../process/work-process';
import { AbstractJobProcessor } from '../processor';
import { QueueManager } from '../queue';
import { QueueWorker } from '../worker';
import QueueModule from '..';

describe('queue', () => {
  describe('QueueModule', () => {
    const module = new QueueModule();

    const createContainer = () => {
      const serviceContainer = new ServiceContainer();
      serviceContainer.addService('event_manager', new EventManager());
      serviceContainer.addService('logger_factory', new LoggerFactory());
      serviceContainer.setParameter('queue', {
        adapter: 'memory',
        queues: { emails: { concurrency: 1, retry: { attempts: 1, delay: 0, multiplier: 1 } } },
      });
      module.provides.forEach(
        (provided) => provided.kind === 'service' && serviceContainer.register(provided),
      );
      return serviceContainer;
    };

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });

      it('should provide the memory adapter, the manager, the worker and the process, under their names', () => {
        expect(
          module.provides.flatMap((provided) =>
            provided.kind === 'service' ? [[provided.name, provided.ctor]] : [],
          ),
        ).toEqual([
          ['queue_memory_adapter', MemoryQueueAdapter],
          ['queue_manager', QueueManager],
          ['queue_worker', QueueWorker],
          ['queue_work_process', WorkProcess],
        ]);
      });

      it('should build services that work together', async () => {
        const serviceContainer = createContainer();
        const processed: unknown[] = [];
        class Processor extends AbstractJobProcessor {
          @Process({ queue: 'emails' })
          process(job: { data: unknown }) {
            processed.push(job.data);
          }
        }
        serviceContainer.registerService('processor', Processor, []);

        const [process] = serviceContainer.getAllInstancesOf(AbstractProcess);
        expect(process).toBeInstanceOf(WorkProcess);
        expect(serviceContainer.getAllInstancesOf(AbstractQueueAdapter)).toEqual([
          expect.any(MemoryQueueAdapter),
        ]);

        await serviceContainer.getInstanceOf(QueueWorker).start();
        await serviceContainer.getInstanceOf(QueueManager).get('emails').send('welcome', 'jane');
        await vi.waitFor(() => expect(processed).toEqual(['jane']));
      });
    });

    describe('#getEventHandlers', () => {
      it('should listen to POST_INIT and to the end of every process', () => {
        expect(module.getEventHandlers()).toEqual([
          { type: '@lifecycle/INIT_EVENTS/POST_INIT', listener: module.handlePostInit },
          {
            type: '@process-manager/PROCESS_EVENT/POST_TERMINATE',
            listener: module.handlePostTerminate,
          },
        ]);
      });
    });

    describe('#handlePostTerminate', () => {
      it('should close the adapter, if anything used it', async () => {
        const serviceContainer = createContainer();
        module.handlePostInit(new PostInitEvent({ serviceContainer } as any));
        const [adapter] = serviceContainer.getAllInstancesOf(AbstractQueueAdapter);
        const close = vi.spyOn(adapter, 'close');

        await module.handlePostTerminate();
        expect(close).not.toHaveBeenCalled();

        await serviceContainer.getInstanceOf(QueueManager).get('emails').send('welcome');
        const unused = createContainer();
        module.handlePostInit(new PostInitEvent({ serviceContainer } as any));
        await module.handlePostTerminate();
        expect(close).toHaveBeenCalledTimes(1);
        expect(unused).not.toBe(serviceContainer);
      });
    });
  });
});
