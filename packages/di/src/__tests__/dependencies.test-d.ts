import { describe, it, expectTypeOf } from 'vitest';

import {
  allInstancesOf,
  AllInstancesOfDependency,
  Constructor,
  Dependency,
  DepsFor,
  derived,
  DerivedDependency,
  instanceOf,
  Injected,
  InstanceOfDependency,
  parameter,
  ParameterDependency,
} from '../dependencies.js';
import { ServiceContainer } from '../service-container.js';

abstract class AbstractLogger {
  abstract log(message: string): void;
}
class ConsoleLogger extends AbstractLogger {
  log() {}
}
class Mailer {
  send() {}
}
class NoDependency {}
class Notifier {
  constructor(
    public prefix: string,
    public logger: AbstractLogger,
    public mailers: Mailer[],
    public retries?: number,
  ) {}
}

const container = new ServiceContainer();
const typed = <T>(): ParameterDependency<T> => parameter('typed' as string);


describe('dependency-injection/types', () => {
  describe('descriptors', () => {
    it('should carry the type of the value they resolve to', () => {
      expectTypeOf(instanceOf(Mailer)).toEqualTypeOf<InstanceOfDependency<Mailer>>();
      expectTypeOf(allInstancesOf(Mailer)).toEqualTypeOf<AllInstancesOfDependency<Mailer[]>>();
      expectTypeOf(parameter('path' as string)).toEqualTypeOf<ParameterDependency<any>>();
    });

    it('should type a derived value from its source', () => {
      expectTypeOf(derived(instanceOf(Mailer), (mailer) => mailer.send)).toEqualTypeOf<
        DerivedDependency<() => void>
      >();
      expectTypeOf(derived(allInstancesOf(Mailer), (mailers) => mailers.length)).toEqualTypeOf<
        DerivedDependency<number>
      >();
      expectTypeOf(derived(typed<string>(), (value) => value.split(','))).toEqualTypeOf<
        DerivedDependency<string[]>
      >();
      // @ts-expect-error a Mailer has no "log" method
      derived(instanceOf(Mailer), (mailer) => mailer.log);
    });

    it('should accept abstract classes', () => {
      expectTypeOf(instanceOf(AbstractLogger)).toEqualTypeOf<InstanceOfDependency<AbstractLogger>>();
      expectTypeOf(allInstancesOf(AbstractLogger)).toEqualTypeOf<
        AllInstancesOfDependency<AbstractLogger[]>
      >();
    });

    it('should map a constructor to its dependencies and dependencies to their values', () => {
      expectTypeOf<DepsFor<ConstructorParameters<typeof Notifier>>>().toEqualTypeOf<
        [
          prefix: Dependency<string>,
          logger: Dependency<AbstractLogger>,
          mailers: Dependency<Mailer[]>,
          retries?: Dependency<number | undefined>,
        ]
      >();
      expectTypeOf<
        Injected<
          readonly [
            ParameterDependency<string>,
            InstanceOfDependency<Mailer>,
            AllInstancesOfDependency<Mailer[]>,
            ParameterDependency<any>,
          ]
        >
      >().toEqualTypeOf<[string, Mailer, Mailer[], any]>();
    });
  });

  describe('ServiceContainer#registerService', () => {
    it('should accept a list matching the parameters of the constructor', () => {
      container.registerService('notifier', Notifier, [
        parameter('environment'),
        instanceOf(AbstractLogger),
        allInstancesOf(Mailer),
      ]);
      // A subclass, an optional parameter
      container.registerService('notifier', Notifier, [
        typed<string>(),
        instanceOf(ConsoleLogger),
        typed<Mailer[]>(),
        typed<number>(),
      ]);
    });

    it('should check a derived value against the parameter it is injected in', () => {
      container.registerService('notifier', Notifier, [
        derived(instanceOf(Mailer), () => 'prefix'),
        derived(allInstancesOf(AbstractLogger), ([logger]) => logger),
        allInstancesOf(Mailer),
      ]);
      container.registerService('notifier', Notifier, [
        // @ts-expect-error a number where the prefix is expected
        derived(instanceOf(Mailer), () => 1),
        instanceOf(AbstractLogger),
        allInstancesOf(Mailer),
      ]);
    });

    it('should only allow leaving the list out when no parameter is required', () => {
      container.registerService('no_dependency', NoDependency);
      container.registerService('no_dependency', NoDependency, []);
      // @ts-expect-error the dependencies of Notifier are missing
      container.registerService('notifier', Notifier);
    });

    it('should reject a wrong count', () => {
      // prettier-ignore
      // @ts-expect-error mailers is missing
      container.registerService('notifier', Notifier, [parameter('environment'), instanceOf(AbstractLogger)]);
      // prettier-ignore
      // @ts-expect-error the constructor has four parameters
      container.registerService('notifier', Notifier, [parameter('environment'), instanceOf(AbstractLogger), allInstancesOf(Mailer), typed<number>(), typed<number>()]);
      // @ts-expect-error the constructor has no parameter
      container.registerService('no_dependency', NoDependency, [instanceOf(AbstractLogger)]);
    });

    it('should reject a wrong order', () => {
      container.registerService('notifier', Notifier, [
        // @ts-expect-error a logger where the prefix is expected
        instanceOf(AbstractLogger),
        typed<any>(),
        allInstancesOf(Mailer),
      ]);
    });

    it('should reject a wrong type', () => {
      container.registerService('notifier', Notifier, [
        parameter('environment'),
        // @ts-expect-error a Mailer is not an AbstractLogger
        instanceOf(Mailer),
        // @ts-expect-error one instance where an array is expected
        instanceOf(Mailer),
        // @ts-expect-error a string where a number is expected
        typed<string>(),
      ]);
      container.registerService('notifier', Notifier, [
        parameter('environment'),
        // @ts-expect-error an array where one instance is expected
        allInstancesOf(AbstractLogger),
        allInstancesOf(Mailer),
      ]);
    });

    it('should accept any list for a constructor whose parameters are not known', () => {
      const ctor = Notifier as Constructor;
      const dependencies: Dependency[] = [];
      container.registerService('notifier', ctor, dependencies);
      container.registerService('notifier', ctor);
    });
  });

  describe('ServiceContainer getters', () => {
    it('should infer the type from the class, abstract or not', () => {
      expectTypeOf(container.getInstanceOf(AbstractLogger)).toEqualTypeOf<AbstractLogger>();
      expectTypeOf(container.getAllInstancesOf(AbstractLogger)).toEqualTypeOf<AbstractLogger[]>();
      expectTypeOf(container.getDependency(instanceOf(Mailer))).toEqualTypeOf<Mailer>();
      expectTypeOf(container.getDependency(allInstancesOf(Mailer))).toEqualTypeOf<Mailer[]>();
    });

    it('should keep accepting an explicit type', () => {
      expectTypeOf(container.getInstanceOf<AbstractLogger>(ConsoleLogger)).toEqualTypeOf<AbstractLogger>();
    });
  });
});
