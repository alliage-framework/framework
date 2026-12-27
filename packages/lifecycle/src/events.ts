import { ServiceContainer } from '@alliage/di';
import { INITIALIZATION_CONTEXT, Arguments } from '@alliage/framework';

export class AbstractEvent<E, P extends object = object> {
  private type: E;

  private payload: P;

  constructor(type: E, payload: P) {
    this.type = type;
    this.payload = payload;
  }

  getType(): E {
    return this.type;
  }

  protected getPayload(): P {
    return Object.freeze(this.payload);
  }
}

export abstract class AbstractWritableEvent<E, P extends object = object> extends AbstractEvent<
  E,
  P
> {
  private writablePayload: P;

  constructor(type: E, payload: P) {
    super(type, payload);
    this.writablePayload = { ...this.getPayload() };
  }

  protected getWritablePayload() {
    return this.writablePayload;
  }
}

/**
 * A class of events: what `EventManager.on()` and `on()` take to say which
 * event is listened to. Its static `type` is the name the event is emitted
 * under.
 */
export interface EventClass<E extends AbstractEvent<unknown> = AbstractEvent<unknown>> {
  readonly type: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new (...args: any): E;
}

export type EventListener<E> = (event: E) => void | Promise<void>;

/**
 * A listener attached to the name of the event it listens to: what
 * `getEventHandlers()` returns a list of.
 */
export interface EventBinding {
  readonly type: string;
  // The listeners of a list take different events: the type of each is
  // checked by `on()`, which is the only way to create a binding
  readonly listener: EventListener<never>;
  readonly priority?: number;
}

export interface ListenerOptions {
  /**
   * The listeners of an event are called from the highest priority to the lowest, and in
   * the order they were subscribed in among those of the same priority. 0 by default
   */
  priority?: number;
}

/**
 * Binds a listener to a class of events. The type of the event is the one the
 * listener receives, so a listener written for another event does not compile.
 */
export function on<C extends EventClass>(
  event: C,
  listener: EventListener<InstanceType<C>>,
  options: ListenerOptions = {},
): EventBinding {
  return { type: event.type, listener, priority: options.priority };
}

/**
 * An event created by `defineEvent()`: one getter per field of its payload
 * (frozen for the fields listed in `frozen`) and one setter per field listed
 * in `writable`.
 */
export type DefinedEvent<
  N extends string,
  P extends object,
  W extends keyof P = never,
  F extends keyof P = never,
> = AbstractWritableEvent<N, P> & {
  [K in keyof P & string as `get${Capitalize<K>}`]: () => K extends F ? Readonly<P[K]> : P[K];
} & {
  [K in W & string as `set${Capitalize<K>}`]: (value: P[K]) => DefinedEvent<N, P, W, F>;
};

export interface DefinedEventClass<
  N extends string,
  P extends object,
  W extends keyof P = never,
  F extends keyof P = never,
> {
  readonly type: N;
  new (payload: P): DefinedEvent<N, P, W, F>;
}

const accessor = (prefix: string, key: string) => `${prefix}${key[0].toUpperCase()}${key.slice(1)}`;

/**
 * Declares an event in one place: its name, its payload, and what a listener
 * may change.
 *
 *   class PreExecuteEvent extends defineEvent<{ process: AbstractProcess; env: string }>()(
 *     '@process-manager/PROCESS_EVENT/PRE_EXECUTE',
 *     { writable: ['process'] },
 *   ) {}
 *
 * The payload is given first and alone, because TypeScript cannot infer the
 * name and the options next to a type argument that is written out. Its
 * fields cannot be optional (use `| undefined`): the accessors are created
 * from the fields of the payloads the events are built with.
 */
export function defineEvent<P extends Required<P>>() {
  return <const N extends string, W extends keyof P = never, F extends keyof P = never>(
    type: N,
    options: { writable?: readonly W[]; frozen?: readonly F[] } = {},
  ): DefinedEventClass<N, P, W, F> => {
    const writable: readonly PropertyKey[] = options.writable ?? [];
    const frozen: readonly PropertyKey[] = options.frozen ?? [];

    class Event extends AbstractWritableEvent<N, P> {
      static readonly type = type;

      constructor(payload: P) {
        super(type, payload);
        // On the prototype, so that the class extending this one can define
        // methods of its own next to the accessors
        const prototype = Event.prototype as unknown as Record<string, unknown>;
        Object.keys(payload).forEach((name) => {
          const key = name as keyof P;
          prototype[accessor('get', name)] ??= function get(this: Event) {
            const value = this.getWritablePayload()[key];
            return frozen.includes(key) ? Object.freeze(value) : value;
          };
          if (writable.includes(key)) {
            prototype[accessor('set', name)] ??= function set(this: Event, value: P[keyof P]) {
              this.getWritablePayload()[key] = value;
              return this;
            };
          }
        });
      }
    }

    return Event as unknown as DefinedEventClass<N, P, W, F>;
  };
}

export interface LifeCycleEventPayload {
  serviceContainer: ServiceContainer;
  arguments: Arguments;
  env: string;
}

export interface LifeCycleInitEventPayload extends LifeCycleEventPayload {
  context: INITIALIZATION_CONTEXT;
}

export class PreInitEvent extends defineEvent<LifeCycleInitEventPayload>()(
  '@lifecycle/INIT_EVENTS/PRE_INIT',
) {}

export class InitEvent extends defineEvent<LifeCycleInitEventPayload>()(
  '@lifecycle/INIT_EVENTS/INIT',
) {}

export class PostInitEvent extends defineEvent<LifeCycleInitEventPayload>()(
  '@lifecycle/INIT_EVENTS/POST_INIT',
) {}

/** Any event of the init phase: what a handler serving the whole phase takes */
export type LifeCycleInitEvent = PreInitEvent | InitEvent | PostInitEvent;

export class PreInstallEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/INSTALL_EVENTS/PRE_INSTALL',
) {}

export class InstallEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/INSTALL_EVENTS/INSTALL',
) {}

export class PostInstallEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/INSTALL_EVENTS/POST_INSTALL',
) {}

/** Any event of the install phase: what a handler serving the whole phase takes */
export type LifeCycleInstallEvent = PreInstallEvent | InstallEvent | PostInstallEvent;

export class PreBuildEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/BUILD_EVENTS/PRE_BUILD',
) {}

export class BuildEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/BUILD_EVENTS/BUILD',
) {}

export class PostBuildEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/BUILD_EVENTS/POST_BUILD',
) {}

/** Any event of the build phase: what a handler serving the whole phase takes */
export type LifeCycleBuildEvent = PreBuildEvent | BuildEvent | PostBuildEvent;

export class PreRunEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/RUN_EVENTS/PRE_RUN',
) {}

export class RunEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/RUN_EVENTS/RUN',
) {}

export class PostRunEvent extends defineEvent<LifeCycleEventPayload>()(
  '@lifecycle/RUN_EVENTS/POST_RUN',
) {}

/** Any event of the run phase: what a handler serving the whole phase takes */
export type LifeCycleRunEvent = PreRunEvent | RunEvent | PostRunEvent;
