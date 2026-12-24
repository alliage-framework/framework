import { EventBinding } from '@alliage/lifecycle';

export abstract class AbstractEventsListener {
  /**
   * The events the listener listens to: `[on(MyEvent, this.handleMyEvent)]`.
   */
  getEventHandlers(): EventBinding[] {
    return [];
  }
}
