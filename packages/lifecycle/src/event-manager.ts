import { AbstractEvent, EventBinding, EventClass, EventListener } from './events.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyListener = (...args: any[]) => void | Promise<void>;

export class EventManager {
  private events: Record<string, AnyListener[] | undefined> = {};

  /**
   * Subscribes a listener to a class of events, or a binding created by
   * `on()`. Returns the function that unsubscribes it.
   */
  on<C extends EventClass>(event: C, listener: EventListener<InstanceType<C>>): () => void;
  on(binding: EventBinding): () => void;
  on(target: EventClass | EventBinding, listener?: AnyListener) {
    // A class of events and a binding both carry the name of the event
    const { type } = target;
    // What an application gave is checked: without it, the name of an event given as a
    // string, as events were once subscribed, would subscribe to nothing without a word
    if (typeof type !== 'string') {
      throw new TypeError(
        'EventManager.on() takes a class of events (a class with a static "type") or a binding created by on()',
      );
    }
    const listeners = this.events[type] ?? [];
    this.events[type] = listeners;
    const subscribed = listener ?? ((target as EventBinding).listener as AnyListener);
    // One function per subscription: what is removed is this subscription, wherever the others
    // have moved it to, and not another subscription of the same listener
    const subscription: AnyListener = (...args) => subscribed(...args);
    listeners.push(subscription);
    return () => {
      const index = listeners.indexOf(subscription);
      if (index !== -1) {
        listeners.splice(index, 1);
      }
    };
  }

  /**
   * Calls the listeners of the event one after the other, then returns the
   * event, from which the values a listener may have changed are read back.
   */
  async emit<E extends AbstractEvent<unknown>>(event: E): Promise<E> {
    if (typeof event?.getType !== 'function') {
      throw new TypeError('EventManager.emit() takes an event: emit(new MyEvent(payload))');
    }
    // A copy: a listener that unsubscribes while it is called must not make the next one skipped
    for (const listener of [...(this.events[event.getType() as string] ?? [])]) {
      await listener(event);
    }
    return event;
  }
}
