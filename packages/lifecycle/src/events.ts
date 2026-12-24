import { ServiceContainer } from '@alliage/di';
import { INITIALIZATION_CONTEXT, Arguments } from '@alliage/framework';

export enum INIT_EVENTS {
  PRE_INIT = '@lifecycle/INIT_EVENTS/PRE_INIT',
  INIT = '@lifecycle/INIT_EVENTS/INIT',
  POST_INIT = '@lifecycle/INIT_EVENTS/POST_INIT',
}

export enum INSTALL_EVENTS {
  PRE_INSTALL = '@lifecycle/INSTALL_EVENTS/PRE_INSTALL',
  INSTALL = '@lifecycle/INSTALL_EVENTS/INSTALL',
  POST_INSTALL = '@lifecycle/INSTALL_EVENTS/POST_INSTALL',
}

export enum BUILD_EVENTS {
  PRE_BUILD = '@lifecycle/BUILD_EVENTS/PRE_BUILD',
  BUILD = '@lifecycle/BUILD_EVENTS/BUILD',
  POST_BUILD = '@lifecycle/BUILD_EVENTS/POST_BUILD',
}

export enum RUN_EVENTS {
  PRE_RUN = '@lifecycle/RUN_EVENTS/PRE_RUN',
  RUN = '@lifecycle/RUN_EVENTS/RUN',
  POST_RUN = '@lifecycle/RUN_EVENTS/POST_RUN',
}

export type LifeCycleEvent = INIT_EVENTS | INSTALL_EVENTS | BUILD_EVENTS | RUN_EVENTS;

export interface LifeCycleEventPayload {
  serviceContainer: ServiceContainer;
  args: Arguments;
  env: string;
}

export interface LifeCycleInitEventPayload extends LifeCycleEventPayload {
  context: INITIALIZATION_CONTEXT;
}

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

  /**
   * @deprecated Give the event itself to `EventManager.emit()`.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  static getParams(...args: unknown[]): [string, AbstractEvent<any, any>] {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const event = new (this as any)(...args);
    return [event.getType(), event];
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
}

/**
 * Binds a listener to a class of events. The type of the event is the one the
 * listener receives, so a listener written for another event does not compile.
 */
export function on<C extends EventClass>(
  event: C,
  listener: EventListener<InstanceType<C>>,
): EventBinding {
  return { type: event.type, listener };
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

export abstract class AbstractLifeCycleEvent<
  E,
  P extends LifeCycleEventPayload = LifeCycleEventPayload
> extends AbstractEvent<E, P> {
  getServiceContainer() {
    return this.getPayload().serviceContainer;
  }

  getArguments() {
    return this.getPayload().args;
  }

  getEnv() {
    return this.getPayload().env;
  }
}

export class LifeCycleInitEvent extends AbstractLifeCycleEvent<
  INIT_EVENTS,
  LifeCycleInitEventPayload
> {
  getContext() {
    return this.getPayload().context;
  }
}

export class LifeCycleInstallEvent extends AbstractLifeCycleEvent<INSTALL_EVENTS> {}

export class LifeCycleBuildEvent extends AbstractLifeCycleEvent<BUILD_EVENTS> {}

export class LifeCycleRunEvent extends AbstractLifeCycleEvent<RUN_EVENTS> {}

// One class per event, which is what a listener subscribes with. Each extends
// the class of its phase, so a handler can take any event of that phase.

export class PreInitEvent extends LifeCycleInitEvent {
  static readonly type = INIT_EVENTS.PRE_INIT;

  constructor(payload: LifeCycleInitEventPayload) {
    super(INIT_EVENTS.PRE_INIT, payload);
  }
}

export class InitEvent extends LifeCycleInitEvent {
  static readonly type = INIT_EVENTS.INIT;

  constructor(payload: LifeCycleInitEventPayload) {
    super(INIT_EVENTS.INIT, payload);
  }
}

export class PostInitEvent extends LifeCycleInitEvent {
  static readonly type = INIT_EVENTS.POST_INIT;

  constructor(payload: LifeCycleInitEventPayload) {
    super(INIT_EVENTS.POST_INIT, payload);
  }
}

export class PreInstallEvent extends LifeCycleInstallEvent {
  static readonly type = INSTALL_EVENTS.PRE_INSTALL;

  constructor(payload: LifeCycleEventPayload) {
    super(INSTALL_EVENTS.PRE_INSTALL, payload);
  }
}

export class InstallEvent extends LifeCycleInstallEvent {
  static readonly type = INSTALL_EVENTS.INSTALL;

  constructor(payload: LifeCycleEventPayload) {
    super(INSTALL_EVENTS.INSTALL, payload);
  }
}

export class PostInstallEvent extends LifeCycleInstallEvent {
  static readonly type = INSTALL_EVENTS.POST_INSTALL;

  constructor(payload: LifeCycleEventPayload) {
    super(INSTALL_EVENTS.POST_INSTALL, payload);
  }
}

export class PreBuildEvent extends LifeCycleBuildEvent {
  static readonly type = BUILD_EVENTS.PRE_BUILD;

  constructor(payload: LifeCycleEventPayload) {
    super(BUILD_EVENTS.PRE_BUILD, payload);
  }
}

export class BuildEvent extends LifeCycleBuildEvent {
  static readonly type = BUILD_EVENTS.BUILD;

  constructor(payload: LifeCycleEventPayload) {
    super(BUILD_EVENTS.BUILD, payload);
  }
}

export class PostBuildEvent extends LifeCycleBuildEvent {
  static readonly type = BUILD_EVENTS.POST_BUILD;

  constructor(payload: LifeCycleEventPayload) {
    super(BUILD_EVENTS.POST_BUILD, payload);
  }
}

export class PreRunEvent extends LifeCycleRunEvent {
  static readonly type = RUN_EVENTS.PRE_RUN;

  constructor(payload: LifeCycleEventPayload) {
    super(RUN_EVENTS.PRE_RUN, payload);
  }
}

export class RunEvent extends LifeCycleRunEvent {
  static readonly type = RUN_EVENTS.RUN;

  constructor(payload: LifeCycleEventPayload) {
    super(RUN_EVENTS.RUN, payload);
  }
}

export class PostRunEvent extends LifeCycleRunEvent {
  static readonly type = RUN_EVENTS.POST_RUN;

  constructor(payload: LifeCycleEventPayload) {
    super(RUN_EVENTS.POST_RUN, payload);
  }
}
