import {
  Class,
  Constructor,
  Dependency,
  ParameterDefinition,
  DepsFor,
  service,
  DEPENDENCY,
  instanceOf,
  allInstancesOf,
  parameter,
  ParameterGetter,
  ParameterPath,
  ParameterRegistry,
  ParameterValue,
  ServiceDefinition,
  ServiceRegistry,
} from './dependencies.js';

export enum SERVICE_STATE {
  NOT_LOADED = 'SERVICE_STATE/NOT_LOADED',
  LOADING = 'SERVICE_STATE/LOADING',
  LOADED = 'SERVICE_STATE/LOADED',
}

interface Service {
  instance: object | null;
  ctor: Constructor;
  dependencies: Dependency[];
  state: SERVICE_STATE;
}

type Parameter = string | number | boolean | Parameter[] | { [key: string]: Parameter };

export class ServiceContainerError extends Error {}
export class AlreadyRegisteredError extends ServiceContainerError {}
export class AlreadyExistingParameterError extends ServiceContainerError {}
export class FrozenError extends ServiceContainerError {}
export class UnknownServiceError extends ServiceContainerError {}
export class UnknownParameterError extends ServiceContainerError {}
export class CircularReferenceError extends ServiceContainerError {}
export class InstanceNotFoundError extends ServiceContainerError {}
export class UnhandledDependencyType extends ServiceContainerError {}

export class ServiceContainer {
  private serviceBag: Map<string, Service>;

  private parameterBag: Map<string, Parameter>;

  private isFrozen: boolean;

  constructor() {
    this.serviceBag = new Map();
    this.parameterBag = new Map();
    this.isFrozen = false;
  }

  public freeze() {
    this.isFrozen = true;
    return this;
  }

  private throwIfFrozen() {
    if (this.isFrozen) {
      throw new FrozenError('The service container is frozen.');
    }
  }

  private throwIfAlreadyExists(name: string) {
    if (this.serviceBag.has(name)) {
      throw new AlreadyRegisteredError(`Service "${name}" has already been registered`);
    }
  }

  /**
   * The list of dependencies is checked against the parameters of the
   * constructor, and can only be left out when none of them is required
   */
  public registerService<A extends unknown[]>(
    name: string,
    ctor: new (...args: A) => object,
    ...[dependencies]: [] extends A ? [dependencies?: DepsFor<A>] : [dependencies: DepsFor<A>]
  ): this;
  public registerService(name: string, ctor: Constructor, dependencies: Dependency[] = []) {
    this.throwIfFrozen();
    this.throwIfAlreadyExists(name);
    this.serviceBag.set(name, {
      instance: null,
      ctor,
      dependencies,
      state: SERVICE_STATE.NOT_LOADED,
    });
    return this;
  }

  public register(definition: ServiceDefinition) {
    return this.registerService(definition.name, definition.ctor, definition.dependencies);
  }

  public addService(name: string, instance: object) {
    this.throwIfFrozen();
    this.throwIfAlreadyExists(name);
    this.serviceBag.set(name, {
      instance,
      ctor: instance.constructor as Constructor,
      dependencies: [],
      state: SERVICE_STATE.LOADED,
    });

    return this;
  }

  public setParameter<N extends string>(
    name: N,
    value: N extends keyof ParameterRegistry ? ParameterRegistry[N] : Parameter,
  ) {
    this.throwIfFrozen();
    if (this.parameterBag.has(name)) {
      throw new AlreadyExistingParameterError(`The parameter "${name}" already exists`);
    }
    this.parameterBag.set(name, value as Parameter);

    return this;
  }

  public getService<N extends keyof ServiceRegistry>(name: N) {
    return this.getDependency<ServiceRegistry[N]>(service(name));
  }

  public getInstanceOf<T extends object>(ctor: Class<T>) {
    return this.getDependency(instanceOf(ctor));
  }

  public getAllInstancesOf<T extends object>(ctor: Class<T>) {
    return this.getDependency(allInstancesOf(ctor));
  }

  // The type is read from the ParameterRegistry; `getParameter<T>(path)`
  // still overrides it, for a parameter that is not declared there.
  public getParameter<T>(definition: ParameterDefinition<T>): Exclude<T, undefined>;
  public getParameter<T = never, P extends string = string>(
    path: ParameterPath<P>,
  ): [T] extends [never] ? ParameterValue<P> : T;
  public getParameter(path: string | ParameterDefinition<unknown>) {
    return this.getDependency(parameter(path as string));
  }

  public getDependency<T = unknown>(dependency: Dependency<T>): T {
    return <T>this.loadDependency(dependency);
  }

  private loadDependency(dependency: Dependency): unknown {
    switch (dependency.type) {
      case DEPENDENCY.SERVICE:
        return this.loadService(dependency.name);
      case DEPENDENCY.PARAMETER:
        return this.loadParameter(dependency.getter);
      case DEPENDENCY.INSTANCE_OF:
        return this.loadInstanceOf(dependency.ctor);
      case DEPENDENCY.ALL_INSTANCES_OF:
        return this.loadAllInstancesOf(dependency.ctor);
      case DEPENDENCY.DERIVED:
        return dependency.derive(this.loadDependency(dependency.source));
      default:
        throw new UnhandledDependencyType(`Can't handle this dependency type`);
    }
  }

  private loadService(name: string) {
    const loadedService = this.serviceBag.get(name);
    if (!loadedService) {
      throw new UnknownServiceError(`The service "${name}" does not exist`);
    }
    if (loadedService.state === SERVICE_STATE.LOADING) {
      throw new CircularReferenceError(`Circular reference of the "${name}" service`);
    }
    if (loadedService.state === SERVICE_STATE.LOADED) {
      return loadedService.instance;
    }
    loadedService.state = SERVICE_STATE.LOADING;

    try {
      const deps: unknown[] = loadedService.dependencies.map((dep) => this.loadDependency(dep));
      const ServiceCtor = loadedService.ctor;
      loadedService.instance = new ServiceCtor(...deps);
    } catch (e) {
      // A failed instantiation is not a circular reference: the next lookup
      // retries, and fails with the real error again
      loadedService.state = SERVICE_STATE.NOT_LOADED;
      throw e;
    }

    loadedService.state = SERVICE_STATE.LOADED;
    return loadedService.instance;
  }

  private loadParameter(getter: ParameterGetter) {
    const res = getter(
      Array.from(this.parameterBag.entries()).reduce(
        (acc, [key, value]) => {
          acc[key] = value;
          return acc;
        },
        {} as { [key: string]: Parameter },
      ) as unknown as ParameterRegistry,
    );

    if (res === undefined) {
      throw new UnknownParameterError(`The parameter '${getter.name}' does not exist`);
    }

    return res;
  }

  private loadInstanceOf(ctor: Class) {
    const serviceName = this.getServiceNameByConstructor(ctor).next().value;
    if (!serviceName) {
      throw new InstanceNotFoundError(`Can't find any instance of ${ctor}`);
    }
    return this.loadService(serviceName);
  }

  private loadAllInstancesOf(ctor: Class) {
    const instances = [];
    for (const name of this.getServiceNameByConstructor(ctor)) {
      instances.push(this.loadService(name));
    }
    return instances;
  }

  private *getServiceNameByConstructor(ctor: Class) {
    for (const [name, serviceDetails] of this.serviceBag) {
      if (
        serviceDetails.ctor === ctor ||
        serviceDetails.ctor.prototype === ctor ||
        serviceDetails.ctor.prototype instanceof ctor
      ) {
        yield name;
      }
    }
  }
}
