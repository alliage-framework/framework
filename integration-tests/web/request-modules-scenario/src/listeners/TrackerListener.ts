import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { ThrottlerPreCheckEvent } from '@alliage/throttler';
import { Service } from '@alliage/service-loader';

/**
 * Counts the clients that have an API key by their key rather than by their address
 */
@Service('tracker-listener')
export default class TrackerListener extends AbstractEventsListener {
  getEventHandlers() {
    return [on(ThrottlerPreCheckEvent, this.handlePreCheck)];
  }

  handlePreCheck = (event: ThrottlerPreCheckEvent) => {
    const apiKey = event.getRequest().getHeader('X-Api-Key');
    if (apiKey) {
      event.setTracker(apiKey);
    }
  };
}
