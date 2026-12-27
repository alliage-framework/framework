import { EventManager } from '@alliage/lifecycle';
import { adapterConformanceCases } from '@alliage/queue/dist/conformance.js';
import { describe, it, beforeAll, vi } from 'vitest';

import { BullMQQueueAdapter } from '../src/adapter.js';

import { REDIS_URL, assertRedisIsReachable } from './redis.js';

describe('BullMQ adapter', () => {
  beforeAll(assertRedisIsReachable);

  it.each(adapterConformanceCases)('$name', async ({ run }) => {
    await run(
      () =>
        new BullMQQueueAdapter(
          { connection: { url: REDIS_URL }, prefix: 'alliage-conformance' },
          new EventManager(),
          { error: vi.fn() } as any,
        ),
    );
  });
});
