import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { GuardDeniedEvent } from '@alliage/guard';
import { on } from '@alliage/lifecycle';
import { Service } from '@alliage/service-loader';

/**
 * Gives the clients that ask for JSON the refusals in the shape of the errors of an API
 */
@Service('denial-listener')
export default class DenialListener extends AbstractEventsListener {
  getEventHandlers() {
    return [on(GuardDeniedEvent, this.handleDenied)];
  }

  handleDenied = (event: GuardDeniedEvent) => {
    if (event.getRequest().getHeader('Accept') === 'application/json') {
      event.setBody({ message: event.getBody(), guard: event.getGuard().constructor.name });
    }
  };
}
