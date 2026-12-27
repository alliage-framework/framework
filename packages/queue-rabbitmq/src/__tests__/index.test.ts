import { ServiceContainer } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';
import { AbstractQueueAdapter } from '@alliage/queue';
import { describe, it, expect } from 'vitest';

import { RabbitMQQueueAdapter } from '../adapter';
import { config } from '../config';
import QueueRabbitMQModule from '..';

describe('queue-rabbitmq', () => {
  describe('QueueRabbitMQModule', () => {
    const module = new QueueRabbitMQModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });

      it('should provide the adapter, which the queue module finds by its class', () => {
        const serviceContainer = new ServiceContainer();
        serviceContainer.addService('event_manager', new EventManager());
        serviceContainer.addService('logger_factory', new LoggerFactory());
        serviceContainer.setParameter('queue-rabbitmq', { url: 'amqp://localhost' });
        module.provides.forEach(
          (provided) => provided.kind === 'service' && serviceContainer.register(provided),
        );

        const [adapter] = serviceContainer.getAllInstancesOf(AbstractQueueAdapter);
        expect(adapter).toBeInstanceOf(RabbitMQQueueAdapter);
        expect(adapter.getName()).toEqual('rabbitmq');
        expect(serviceContainer.getService('queue_rabbitmq_adapter' as any)).toBe(adapter);
      });
    });
  });
});
