import get from 'lodash.get';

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

// A name says nothing about the type of a service or of a parameter yet: `any`
// lets them match every constructor parameter, so only their position is checked
/* eslint-disable @typescript-eslint/no-explicit-any */
export function service(name: string): ServiceDependency<any> {
  return {
    type: DEPENDENCY.SERVICE,
    name,
  };
}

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
