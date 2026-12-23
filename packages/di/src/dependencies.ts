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

// Key of the property that carries a type for the compiler; never set at runtime
declare const TYPE: unique symbol;
export type Type = typeof TYPE;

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ServiceDependency<T = any> {
  type: DEPENDENCY.SERVICE;
  name: string;
  readonly [TYPE]?: T;
}

export interface ParameterDependency {
  type: DEPENDENCY.PARAMETER;
  getter: (parameters: object) => unknown;
}

export interface InstanceOfDependency {
  type: DEPENDENCY.INSTANCE_OF;
  ctor: Constructor;
}

export interface AllInstancesOfDependency {
  type: DEPENDENCY.ALL_INSTANCES_OF;
  ctor: Constructor;
}

export type Dependency =
  | ServiceDependency
  | ParameterDependency
  | InstanceOfDependency
  | AllInstancesOfDependency;

export function service<N extends keyof ServiceRegistry>(
  name: N,
): ServiceDependency<ServiceRegistry[N]> {
  return {
    type: DEPENDENCY.SERVICE,
    name,
  };
}

export type ParameterGetter = (parameters: object) => unknown;

export function parameter(path: string | ParameterGetter): ParameterDependency {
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

export function instanceOf(ctor: Constructor): InstanceOfDependency {
  return {
    type: DEPENDENCY.INSTANCE_OF,
    ctor,
  };
}

export function allInstancesOf(ctor: Constructor): AllInstancesOfDependency {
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

export function defineService<const N extends string, T extends object>(
  name: N,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctor: new (...args: any) => T,
  dependencies: Dependency[] = [],
): ServiceDefinition<N, T> {
  return { kind: 'service', name, ctor, dependencies };
}

/**
 * The services, by name, that the module class `M` lists in its `provides`
 * property. Only meant for the generated `alliage-modules.d.ts`.
 */
export type ServicesOf<M> = M extends { provides: ReadonlyArray<infer D> }
  ? { [S in Extract<D, { kind: 'service'; name: string }> as S['name']]: ProvidedType<S> }
  : // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    {};

/** The same for the configurations of `M`: each one is the parameter named after it. */
export type ParametersOf<M> = M extends { provides: ReadonlyArray<infer D> }
  ? { [C in Extract<D, { kind: 'config'; name: string }> as C['name']]: ProvidedType<C> }
  : // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    {};

type ProvidedType<D> = D extends { readonly [TYPE]?: infer T } ? T : never;
