import { EventManager } from '@alliage/lifecycle';
import { adapterConformanceCases } from '@alliage/queue/dist/conformance.js';
import { describe, it, beforeAll, vi } from 'vitest';

import { RabbitMQQueueAdapter } from '../src/adapter.js';

import { AMQP_URL, assertRabbitMQIsReachable } from './rabbitmq.js';

describe('RabbitMQ adapter', () => {
  beforeAll(assertRabbitMQIsReachable);

  it.each(adapterConformanceCases)('$name', async ({ run }) => {
    await run(
      () =>
        new RabbitMQQueueAdapter({ url: AMQP_URL }, new EventManager(), {
          error: vi.fn(),
          warn: vi.fn(),
        } as any),
    );
  });
});
