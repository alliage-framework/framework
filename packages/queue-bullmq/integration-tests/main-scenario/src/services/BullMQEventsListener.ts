import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { BullMQQueuePreCreateEvent, BullMQWorkerPreCreateEvent } from '@alliage/queue-bullmq';
import { Service } from '@alliage/service-loader';

import { trace } from '../trace.js';

/**
 * Creates the queues and the workers of BullMQ its own way: what the events of the adapter
 * are for
 */
@Service('bullmq_events_listener')
export default class BullMQEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      on(BullMQQueuePreCreateEvent, this.handleQueuePreCreate),
      on(BullMQWorkerPreCreateEvent, this.handleWorkerPreCreate),
    ];
  }

  handleQueuePreCreate = (event: BullMQQueuePreCreateEvent) => {
    const options = event.getOptions();
    trace(
      `QUEUE PRE_CREATE ${event.getQueue()} defaultJobOptions=${JSON.stringify(options.defaultJobOptions)}`,
    );
    // Fewer failed jobs kept than the configuration says
    event.setOptions({
      ...options,
      defaultJobOptions: { ...options.defaultJobOptions, removeOnFail: 50 },
    });
  };

  handleWorkerPreCreate = (event: BullMQWorkerPreCreateEvent) => {
    const options = event.getOptions();
    trace(
      `WORKER PRE_CREATE ${event.getQueue()} concurrency=${options.concurrency} lockDuration=${options.lockDuration}`,
    );
    event.setOptions({ ...options, name: `alliage-${event.getQueue()}` });
  };
}
