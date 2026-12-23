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

export interface ServiceDependency {
  type: DEPENDENCY.SERVICE;
  name: string;
}

/**
 * The parameters of the service container, by name. A module that sets a
 * parameter declares its type by augmenting this interface:
 *
 *     declare module '@alliage/di' {
 *       interface ParameterRegistry {
 *         [CONFIG_NAME]: Config;
 *       }
 *     }
 *
 * A name that is not declared stays usable and is typed `any`.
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

type Resolve<P extends string> = P extends keyof ParameterRegistry
  ? ParameterRegistry[P]
  : P extends `${infer Name}.${infer Rest}`
    ? Name extends keyof ParameterRegistry
      ? Walk<ParameterRegistry[Name], Rest>
      : unknown
    : unknown;

/**
 * The type of the parameter at a dotted path (`'webserver.port'`), read from
 * the ParameterRegistry. `any` where the registry does not say: the path
 * starts with a name that is not declared, goes through an open part of a
 * type (the unlisted keys of a loose object), or uses the bracket syntax
 * (`'list[0]'`). `any` rather than `unknown` so that such a parameter can
 * still be given to a constructor that types its argument.
 */
export type ParameterValue<P extends string> = P extends `${string}[${string}`
  ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
    any
  : unknown extends Resolve<P>
    ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
      any
    : Exclude<Resolve<P>, undefined | null>;

/**
 * Resolves to the path itself, or to `never` when the path starts with a
 * declared name and leads to nothing in its type.
 */
export type ParameterPath<P extends string> = [ParameterValue<P>] extends [never] ? never : P;

/**
 * A parameter declared as a value: its name and, for the compiler only, its
 * type. `defineConfig()` of `@alliage/config-loader` creates one for a
 * configuration.
 */
export interface ParameterDefinition<T> {
  readonly name: string;
  readonly __type?: T;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ParameterDependency<T = any> {
  type: DEPENDENCY.PARAMETER;
  getter: (parameters: ParameterRegistry) => T;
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

export function service(name: string): ServiceDependency {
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
