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
  /**
   * @deprecated Subscribe with the class of the event: `on(MyEvent, listener)`.
   */
  on(type: string, listener: AnyListener): () => void;
  on(target: EventClass | EventBinding | string, listener?: AnyListener) {
    // A class of events and a binding both carry the name of the event
    const type = typeof target === 'string' ? target : target.type;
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
  emit<E extends AbstractEvent<unknown>>(event: E): Promise<E>;
  /**
   * @deprecated Emit the event itself: `emit(new MyEvent(payload))`.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  emit(type: string, ...args: any[]): Promise<void>;
  async emit(target: AbstractEvent<unknown> | string, ...args: unknown[]): Promise<unknown> {
    const [type, params] =
      typeof target === 'string' ? [target, args] : [target.getType() as string, [target]];
    // A copy: a listener that unsubscribes while it is called must not make the next one skipped
    for (const listener of [...(this.events[type] ?? [])]) {
      await listener(...params);
    }
    return typeof target === 'string' ? undefined : target;
  }
}
