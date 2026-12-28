import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { NatsConsumerPreCreateEvent, NatsStreamPreCreateEvent } from '@alliage/queue-nats';
import { Service } from '@alliage/service-loader';

import { trace } from '../trace.js';

/**
 * Creates the stream and the consumers its own way: what the events of the adapter are for
 */
@Service('nats_events_listener')
export default class NatsEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      on(NatsStreamPreCreateEvent, this.handleStreamPreCreate),
      on(NatsConsumerPreCreateEvent, this.handleConsumerPreCreate),
    ];
  }

  handleStreamPreCreate = (event: NatsStreamPreCreateEvent) => {
    trace(`STREAM PRE_CREATE retention=${event.getConfig().retention}`);
    event.setConfig({ ...event.getConfig(), description: 'The jobs of the scenario' });
  };

  handleConsumerPreCreate = (event: NatsConsumerPreCreateEvent) => {
    trace(`CONSUMER PRE_CREATE ${event.getQueue()} durable=${event.getConfig().durable_name}`);
    event.setConfig({ ...event.getConfig(), description: `The workers of ${event.getQueue()}` });
  };
}
