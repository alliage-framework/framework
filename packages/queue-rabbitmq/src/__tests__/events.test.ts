import { describe, it, expect } from 'vitest';

import { RabbitMQQueuePreAssertEvent } from '../events';

describe('queue-rabbitmq/events', () => {
  it('RabbitMQQueuePreAssertEvent', () => {
    const payload = { queue: 'emails', options: { durable: true } };
    const event = new RabbitMQQueuePreAssertEvent(payload);
    const options = { durable: true, arguments: { 'x-queue-type': 'quorum' } };

    expect(RabbitMQQueuePreAssertEvent.type).toEqual('@queue-rabbitmq/QUEUE_EVENTS/PRE_ASSERT');
    expect(event.getType()).toEqual('@queue-rabbitmq/QUEUE_EVENTS/PRE_ASSERT');
    expect(event.getQueue()).toEqual('emails');
    expect(event.getOptions()).toBe(payload.options);
    expect(event.setOptions(options)).toBe(event);
    expect(event.getOptions()).toBe(options);
    expect('setQueue' in event).toBe(false);
  });
});
