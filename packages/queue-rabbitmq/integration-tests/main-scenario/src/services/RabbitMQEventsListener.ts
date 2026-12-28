import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { RabbitMQQueuePreAssertEvent } from '@alliage/queue-rabbitmq';
import { Service } from '@alliage/service-loader';

import { trace } from '../trace.js';

/**
 * Declares the queues of the application its own way: what the event of the adapter is for
 */
@Service('rabbitmq_events_listener')
export default class RabbitMQEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [on(RabbitMQQueuePreAssertEvent, this.handleQueuePreAssert)];
  }

  handleQueuePreAssert = (event: RabbitMQQueuePreAssertEvent) => {
    trace(`PRE_ASSERT ${event.getQueue()} ${JSON.stringify(event.getOptions())}`);
    event.setOptions({ ...event.getOptions(), arguments: { 'x-max-priority': 5 } });
  };
}
