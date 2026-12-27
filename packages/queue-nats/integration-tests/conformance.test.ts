import { randomUUID } from 'crypto';

import { EventManager } from '@alliage/lifecycle';
import { adapterConformanceCases } from '@alliage/queue/dist/conformance.js';
import { jetstreamManager } from '@nats-io/jetstream';
import { connect } from '@nats-io/transport-node';
import { describe, it, beforeAll, afterAll, vi } from 'vitest';

import { NatsQueueAdapter } from '../src/adapter.js';

import { NATS_URL, assertNatsIsReachable } from './nats.js';

describe('NATS adapter', () => {
  // A stream of its own for this run: the server of the tests may be shared
  const run = randomUUID();
  const stream = `CONFORMANCE_${run.replaceAll('-', '')}`;

  beforeAll(assertNatsIsReachable);

  // The stream of this run goes with it
  afterAll(async () => {
    const connection = await connect({ servers: NATS_URL });
    await (await jetstreamManager(connection)).streams.delete(stream);
    await connection.close();
  });

  it.each(adapterConformanceCases)('$name', async ({ run: runCase }) => {
    await runCase(
      () =>
        new NatsQueueAdapter(
          {
            servers: NATS_URL,
            stream,
            subjectPrefix: `conformance.${run}`,
            ackWait: 30000,
          },
          new EventManager(),
          { error: vi.fn() } as any,
        ),
    );
  });
});
