import get from 'lodash.get';

import type { ServiceContainer } from './service-container.js';

export enum DEPENDENCY {
  SERVICE = 'DEPENDENCY/SERVICE',
  PARAMETER = 'DEPENDENCY/PARAMETER',
  INSTANCE_OF = 'DEPENDENCY/INSTANCE_OF',
  ALL_INSTANCES_OF = 'DEPENDENCY/ALL_INSTANCES_OF',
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

export interface ParameterDependency<T = unknown> {
  type: DEPENDENCY.PARAMETER;
  getter: (parameters: object) => unknown;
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

export type Dependency<T = unknown> =
  | ServiceDependency<T>
  | ParameterDependency<T>
  | InstanceOfDependency<T>
  | AllInstancesOfDependency<T>;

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

/** The parameters an application can look up by name; filled like the ServiceRegistry. */
export interface ParameterRegistry {
  environment: string;
}

export function service<N extends keyof ServiceRegistry>(
  name: N,
): ServiceDependency<ServiceRegistry[N]> {
  return {
    type: DEPENDENCY.SERVICE,
    name,
  };
}

// A name says nothing about the type of a parameter yet: `any` lets it match
// every constructor parameter, so only its position is checked
/* eslint-disable @typescript-eslint/no-explicit-any */

export type ParameterGetter = (parameters: object) => unknown;

export function parameter(path: string | ParameterGetter): ParameterDependency<any> {
  let getter: ParameterGetter;
  if (typeof path === 'string') {
    getter = (parameters: object) => get(parameters, path);
    Object.defineProperty(getter, 'name', { value: path });
  } else {
    getter = path;
  }
  return {
    type: DEPENDENCY.PARAMETER,
    getter,
  };
}

/* eslint-enable @typescript-eslint/no-explicit-any */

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
