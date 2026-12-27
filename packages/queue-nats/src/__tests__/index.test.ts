import { ServiceContainer } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import { AbstractQueueAdapter } from '@alliage/queue';
import { describe, it, expect } from 'vitest';

import { NatsQueueAdapter } from '../adapter';
import { config } from '../config';
import QueueNatsModule from '..';

describe('queue-nats', () => {
  describe('QueueNatsModule', () => {
    const module = new QueueNatsModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });

      it('should provide the adapter, which the queue module finds by its class', () => {
        const serviceContainer = new ServiceContainer();
        serviceContainer.addService('event_manager', new EventManager());
        serviceContainer.addService('logger_factory', new LoggerFactory());
        serviceContainer.setParameter('queue-nats', { servers: 'nats://localhost', stream: 'JOBS', subjectPrefix: 'jobs', ackWait: 30000 });
        module.provides.forEach(
          (provided) => provided.kind === 'service' && serviceContainer.register(provided),
        );

        const [adapter] = serviceContainer.getAllInstancesOf(AbstractQueueAdapter);
        expect(adapter).toBeInstanceOf(NatsQueueAdapter);
        expect(adapter.getName()).toEqual('nats');
        expect(serviceContainer.getService('queue_nats_adapter' as any)).toBe(adapter);
      });
    });
  });
});
