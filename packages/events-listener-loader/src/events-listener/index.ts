import { EventBinding } from '@alliage/lifecycle';

/**
 * @deprecated Return a list of bindings from `getEventHandlers()`:
 * `[on(MyEvent, this.handleMyEvent)]`.
 */
export type EventHandlers = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: (event: any) => void | Promise<void>;
};

export abstract class AbstractEventsListener {
  /**
   * The events the listener listens to: `[on(MyEvent, this.handleMyEvent)]`.
   * A map of handlers by event name is still accepted, untyped.
   */
  getEventHandlers(): EventBinding[] | EventHandlers {
    return [];
  }
}
