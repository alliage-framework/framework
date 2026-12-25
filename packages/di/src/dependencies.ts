import get from 'lodash.get';

import type { ServiceContainer } from './service-container.js';

export enum DEPENDENCY {
  SERVICE = 'DEPENDENCY/SERVICE',
  PARAMETER = 'DEPENDENCY/PARAMETER',
  INSTANCE_OF = 'DEPENDENCY/INSTANCE_OF',
  ALL_INSTANCES_OF = 'DEPENDENCY/ALL_INSTANCES_OF',
  DERIVED = 'DEPENDENCY/DERIVED',
}

export type Constructor = {
  // Necessary for representing any constructor
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new (...args: any): any;
};

/**
 * Any class, abstract ones included: what a lookup by class accepts
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Class<T = object> = abstract new (...args: any) => T;

// Each descriptor carries the type of the value the container will inject, in a
// property that only exists for the compiler: a list of dependencies can then
// be checked against the parameters of a constructor.
declare const TYPE: unique symbol;
export type Type = typeof TYPE;

export interface ServiceDependency<T = unknown> {
  type: DEPENDENCY.SERVICE;
  name: string;
  readonly [TYPE]?: T;
}

/**
 * The parameters an application can look up by name, with their type. Filled
 * like the ServiceRegistry, by the generated `alliage-modules.d.ts` (see
 * `ParametersOf`). Inside a module it only holds what `@alliage/di` sets, so a
 * module reads a configuration through its definition: `parameter(config)`.
 */
export interface ParameterRegistry {
  environment: string;
}

// The type found under one path segment, `never` when there is none.
// `undefined` and `null` are dropped on the way: reading through them fails
// at runtime with UnknownParameterError.
type Step<T, K extends string> = T extends undefined | null
  ? never
  : unknown extends T
    ? unknown
    : K extends keyof T
      ? T[K]
      : T extends readonly unknown[]
        ? K extends `${number}`
          ? T[number]
          : never
        : string extends keyof T
          ? T[string]
          : never;

type Walk<T, P extends string> = P extends `${infer K}.${infer Rest}`
  ? Walk<Step<T, K>, Rest>
  : Step<T, P>;

// `never` for a name that is not in the registry. A path that is not a literal
// (built at runtime) cannot be checked and stays open.
type Resolve<P extends string> = string extends P
  ? unknown
  : P extends keyof ParameterRegistry
    ? ParameterRegistry[P]
    : P extends `${infer Name}.${infer Rest}`
      ? Name extends keyof ParameterRegistry
        ? Walk<ParameterRegistry[Name], Rest>
        : never
      : never;

/**
 * The type of the parameter at a dotted path (`'webserver.port'`), read from
 * the ParameterRegistry. `any` where the registry cannot say: the path goes
 * through an open part of a type (the unlisted keys of a loose object), uses
 * the bracket syntax (`'list[0]'`) or is not a literal. `any` rather than
 * `unknown` so that such a parameter can still be given to a constructor that
 * types its argument. `never` when the path starts with a name that is not in
 * the registry, or leads to nothing in its type.
 */
export type ParameterValue<P extends string> = P extends `${string}[${string}`
  ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
    any
  : unknown extends Resolve<P>
    ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
      any
    : Exclude<Resolve<P>, undefined | null>;

/**
 * Resolves to the path itself, or to `never` when no parameter can be there.
 */
export type ParameterPath<P extends string> = [ParameterValue<P>] extends [never] ? never : P;

/**
 * A parameter declared as a value: its name and, for the compiler only, its
 * type. `defineConfig()` of `@alliage/config-loader` creates one for a
 * configuration.
 */
export interface ParameterDefinition<T> {
  readonly name: string;
  readonly [TYPE]?: T;
}

export interface ParameterDependency<T = unknown> {
  type: DEPENDENCY.PARAMETER;
  getter: (parameters: ParameterRegistry) => T;
  readonly [TYPE]?: T;
}

export interface InstanceOfDependency<T = unknown> {
  type: DEPENDENCY.INSTANCE_OF;
  ctor: Class;
  readonly [TYPE]?: T;
}

export interface AllInstancesOfDependency<T = unknown> {
  type: DEPENDENCY.ALL_INSTANCES_OF;
  ctor: Class;
  readonly [TYPE]?: T;
}

export interface DerivedDependency<T = unknown> {
  type: DEPENDENCY.DERIVED;
  source: Dependency;
  // The source is checked by `derived()`, which is what ties it to its type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  derive: (source: any) => T;
  readonly [TYPE]?: T;
}

export type Dependency<T = unknown> =
  | ServiceDependency<T>
  | ParameterDependency<T>
  | InstanceOfDependency<T>
  | AllInstancesOfDependency<T>
  | DerivedDependency<T>;

/**
 * The dependencies a constructor requires, from its parameters: one for each,
 * in order, injecting a value the parameter accepts
 */
export type DepsFor<A extends unknown[]> = { [K in keyof A]: Dependency<A[K]> };

/**
 * The values a list of dependencies injects
 */
export type Injected<D> = {
  -readonly [K in keyof D]: D[K] extends Dependency<infer T> ? T : never;
};

/**
 * The services an application can look up by name, with their type. Nobody
 * writes into it by hand: in an application, the `alliage-modules.d.ts` file
 * that `@alliage/module-installer` generates fills it with what the installed
 * modules provide (see `ServicesOf`). Inside a module it only holds what
 * `@alliage/di` provides, so a module refers to a service by its class.
 */
export interface ServiceRegistry {
  service_container: ServiceContainer;
}

export function service<N extends keyof ServiceRegistry>(
  name: N,
): ServiceDependency<ServiceRegistry[N]> {
  return {
    type: DEPENDENCY.SERVICE,
    name,
  };
}

export type ParameterGetter<T = unknown> = (parameters: ParameterRegistry) => T;

export function parameter<T>(
  definition: ParameterDefinition<T>,
): ParameterDependency<Exclude<T, undefined>>;
export function parameter<T, R>(
  definition: ParameterDefinition<T>,
  select: (value: T) => R,
): ParameterDependency<Exclude<R, undefined>>;
export function parameter<P extends string>(
  path: ParameterPath<P>,
): ParameterDependency<ParameterValue<P>>;
export function parameter<T>(getter: ParameterGetter<T>): ParameterDependency<T>;
export function parameter(
  path: string | ParameterGetter | ParameterDefinition<unknown>,
  select: (value: unknown) => unknown = (value) => value,
): ParameterDependency {
  let getter: ParameterGetter;
  if (typeof path === 'function') {
    getter = path;
  } else if (typeof path === 'string') {
    getter = (parameters: ParameterRegistry) => get(parameters, path);
    Object.defineProperty(getter, 'name', { value: path });
  } else {
    const { name } = path;
    getter = (parameters: ParameterRegistry) => {
      const value = (parameters as unknown as Record<string, unknown>)[name];
      // A parameter that is not set is reported as such, not given to `select`
      return value === undefined ? undefined : select(value);
    };
    Object.defineProperty(getter, 'name', { value: name });
  }
  return {
    type: DEPENDENCY.PARAMETER,
    getter,
  };
}

export function instanceOf<T extends object>(ctor: Class<T>): InstanceOfDependency<T> {
  return {
    type: DEPENDENCY.INSTANCE_OF,
    ctor,
  };
}

export function allInstancesOf<T extends object>(ctor: Class<T>): AllInstancesOfDependency<T[]> {
  return {
    type: DEPENDENCY.ALL_INSTANCES_OF,
    ctor,
  };
}

/**
 * A value computed from another dependency **each time it is injected**: the
 * source is resolved as usual (a service stays a singleton), and every
 * consumer gets its own result — its own logger out of the one factory, its
 * own client out of the one pool.
 */
export function derived<S, T>(
  source: Dependency<S>,
  derive: (source: S) => T,
): DerivedDependency<T> {
  return {
    type: DEPENDENCY.DERIVED,
    source,
    derive,
  };
}

/**
 * A service a module provides: its name, its class and its dependencies, as
 * one value. Listed in the `provides` property of the module class, which is
 * what registers it and what gives its type to its name in the applications.
 */
export interface ServiceDefinition<N extends string = string, T extends object = object> {
  readonly kind: 'service';
  readonly name: N;
  readonly ctor: Constructor;
  readonly dependencies: Dependency[];
  readonly [TYPE]?: T;
}

/**
 * The list of dependencies is checked against the parameters of the
 * constructor, as `ServiceContainer.registerService` does
 */
export function defineService<const N extends string, A extends unknown[], T extends object>(
  name: N,
  ctor: new (...args: A) => T,
  ...[dependencies]: [] extends A ? [dependencies?: DepsFor<A>] : [dependencies: DepsFor<A>]
): ServiceDefinition<N, T>;
export function defineService(
  name: string,
  ctor: Constructor,
  dependencies: Dependency[] = [],
): ServiceDefinition {
  return { kind: 'service', name, ctor, dependencies };
}

// What a module class lists in `provides`. Nothing for a module without the property, and
// nothing for `any` (a module TypeScript cannot resolve), which would otherwise open the
// registries to every name
type Provides<M> = 0 extends 1 & M
  ? never
  : M extends { provides: ReadonlyArray<infer D> }
    ? D
    : never;

// Only a definition whose name is known as a literal gives a name to the registries: the
// `provides` a module inherits untouched from its base class is typed with `string`
type Literal<N extends string> = string extends N ? never : N;

// The type a definition listed in `provides` carries
type Provided<D> = D extends { readonly [TYPE]?: infer T } ? T : never;

/**
 * The services, by name, that the module class `M` lists in its `provides`
 * property. Only meant for the generated `alliage-modules.d.ts`.
 */
export type ServicesOf<M> = Provides<M> extends infer D
  ? { [S in Extract<D, { kind: 'service'; name: string }> as Literal<S['name']>]: Provided<S> }
  : never;

/** The same for the configurations of `M`: each one is the parameter named after it. */
export type ParametersOf<M> = Provides<M> extends infer D
  ? { [C in Extract<D, { kind: 'config'; name: string }> as Literal<C['name']>]: Provided<C> }
  : never;
