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
 * The services known by name, with their type. A module declares the services
 * it registers by augmenting this interface, which gives their type to
 * `service(name)` and `getService(name)` wherever the module is installed:
 *
 *     declare module '@alliage/di' {
 *       interface ServiceRegistry {
 *         'my-service': MyService;
 *       }
 *     }
 */
export interface ServiceRegistry {
  service_container: ServiceContainer;
}

export type ServiceName = keyof ServiceRegistry;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ServiceDependency<T = any> {
  type: DEPENDENCY.SERVICE;
  name: string;
  /** Carries the type of the service for the compiler, never set at runtime */
  readonly __type?: T;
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

export function service<N extends ServiceName>(name: N): ServiceDependency<ServiceRegistry[N]>;
// Names missing from the ServiceRegistry stay allowed, with a type the caller may give
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function service<T = any>(name: string): ServiceDependency<T>;
export function service(name: string): ServiceDependency {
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
