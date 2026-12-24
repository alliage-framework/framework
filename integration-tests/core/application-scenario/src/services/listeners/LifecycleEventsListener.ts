import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on, PostInstallEvent } from '@alliage/lifecycle';
import { Service } from '@alliage/service-loader';

import { trace } from '../../trace.js';

/**
 * Subscribes with the class of the event: each handler receives the event of the class it is
 * bound to
 */
@Service('lifecycle_events_listener')
export default class LifecycleEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [on(PostInstallEvent, this.handlePostInstall)];
  }

  handlePostInstall = (event: PostInstallEvent) => {
    trace(`${event.getType()} (events listener, env: ${event.getEnv()})`);
  };
}
