import {
  AbstractEvent,
  EventBinding,
  EventClass,
  EventListener,
  ListenerOptions,
} from './events.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyListener = (...args: any[]) => void | Promise<void>;

interface Subscription {
  call: AnyListener;
  priority: number;
}

export class EventManager {
  // The subscriptions to each event, in the order they are called in
  private events: Record<string, Subscription[] | undefined> = {};

  /**
   * Subscribes a listener to a class of events, or a binding created by
   * `on()`. Returns the function that unsubscribes it.
   */
  on<C extends EventClass>(
    event: C,
    listener: EventListener<InstanceType<C>>,
    options?: ListenerOptions,
  ): () => void;
  on(binding: EventBinding): () => void;
  on(target: EventClass | EventBinding, listener?: AnyListener, options?: ListenerOptions) {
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
    const binding = target as EventBinding;
    const priority = (listener ? options?.priority : binding.priority) ?? 0;
    // NaN compares to nothing: the listener would be called at a place nobody chose
    if (!Number.isFinite(priority)) {
      throw new TypeError('The priority of a listener must be a finite number');
    }
    // One object per subscription: what is removed is this subscription, wherever the others
    // have moved it to, and not another subscription of the same listener
    const subscription: Subscription = {
      call: listener ?? (binding.listener as AnyListener),
      priority,
    };
    // Before the first one of a lower priority: after those of the same priority
    const next = listeners.findIndex((other) => other.priority < priority);
    listeners.splice(next === -1 ? listeners.length : next, 0, subscription);
    return () => {
      const index = listeners.indexOf(subscription);
      if (index !== -1) {
        listeners.splice(index, 1);
      }
    };
  }

  /**
   * Calls the listeners of the event one after the other, from the highest priority to the
   * lowest, then returns the event, from which the values a listener may have changed are
   * read back.
   */
  async emit<E extends AbstractEvent<unknown>>(event: E): Promise<E> {
    if (typeof event?.getType !== 'function') {
      throw new TypeError('EventManager.emit() takes an event: emit(new MyEvent(payload))');
    }
    // A copy: a listener that unsubscribes while it is called must not make the next one skipped
    for (const { call } of [...(this.events[event.getType() as string] ?? [])]) {
      await call(event);
    }
    return event;
  }
}
