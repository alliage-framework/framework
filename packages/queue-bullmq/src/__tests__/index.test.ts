import { ServiceContainer } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import { AbstractQueueAdapter } from '@alliage/queue';
import { describe, it, expect } from 'vitest';

import { BullMQQueueAdapter } from '../adapter';
import { config } from '../config';
import QueueBullMQModule from '..';

describe('queue-bullmq', () => {
  describe('QueueBullMQModule', () => {
    const module = new QueueBullMQModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });

      it('should provide the adapter, which the queue module finds by its class', () => {
        const serviceContainer = new ServiceContainer();
        serviceContainer.addService('event_manager', new EventManager());
        serviceContainer.addService('logger_factory', new LoggerFactory());
        serviceContainer.setParameter('queue-bullmq', { connection: { url: 'redis://localhost' } });
        module.provides.forEach(
          (provided) => provided.kind === 'service' && serviceContainer.register(provided),
        );

        const [adapter] = serviceContainer.getAllInstancesOf(AbstractQueueAdapter);
        expect(adapter).toBeInstanceOf(BullMQQueueAdapter);
        expect(adapter.getName()).toEqual('bullmq');
        expect(serviceContainer.getService('queue_bullmq_adapter' as any)).toBe(adapter);
      });
    });
  });
});
