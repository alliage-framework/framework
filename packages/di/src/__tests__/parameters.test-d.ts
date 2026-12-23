import {
  parameter,
  ParameterDefinition,
  ParameterDependency,
  ServiceContainer,
} from '../index.js';

// What the file generated in an application does with the modules it loads
declare module '../dependencies.js' {
  interface ParameterRegistry {
    strict: {
      server: { port: number; tls?: { certificate: string } };
      hosts: string[];
      tasks: Record<string, { enabled: boolean }>;
    };
    loose: { [key: string]: unknown; port: number };
  }
}

const typeOf = <T>(dependency: ParameterDependency<T>) => dependency as T;

declare const definition: ParameterDefinition<{ port: number; host?: string }>;

describe('di/parameters types', () => {
  const container = new ServiceContainer();

  describe('#parameter', () => {
    it('should read the type of a declared parameter from the registry', () => {
      expectTypeOf(typeOf(parameter('environment'))).toEqualTypeOf<string>();
      expectTypeOf(typeOf(parameter('strict.server.port'))).toEqualTypeOf<number>();
      expectTypeOf(typeOf(parameter('strict.hosts'))).toEqualTypeOf<string[]>();
      expectTypeOf(typeOf(parameter('strict.hosts.0'))).toEqualTypeOf<string>();
      expectTypeOf(typeOf(parameter('strict.tasks.build.enabled'))).toEqualTypeOf<boolean>();
      expectTypeOf(typeOf(parameter('loose.port'))).toEqualTypeOf<number>();
    });

    it('should drop undefined, as a missing parameter throws', () => {
      expectTypeOf(typeOf(parameter('strict.server.tls'))).toEqualTypeOf<{ certificate: string }>();
      expectTypeOf(typeOf(parameter('strict.server.tls.certificate'))).toEqualTypeOf<string>();
    });

    it('should reject a path that leads nowhere in a declared parameter', () => {
      // @ts-expect-error unknown key
      parameter('strict.server.prot');
      // @ts-expect-error path through a primitive
      parameter('environment.name');
    });

    it('should reject a name that is not in the registry', () => {
      // @ts-expect-error unknown name
      parameter('undeclared');
      // @ts-expect-error unknown name
      parameter('undeclared.value');
    });

    it('should type as any what the registry cannot describe', () => {
      expectTypeOf(typeOf(parameter('loose.other.value'))).toBeAny();
      expectTypeOf(typeOf(parameter('strict.hosts[0]'))).toBeAny();
      expectTypeOf(typeOf(parameter('strict' as string))).toBeAny();
    });

    it('should take the type of a definition', () => {
      expectTypeOf(typeOf(parameter(definition))).toEqualTypeOf<{ port: number; host?: string }>();
      expectTypeOf(typeOf(parameter(definition, (value) => value.port))).toEqualTypeOf<number>();
      expectTypeOf(typeOf(parameter(definition, (value) => value.host))).toEqualTypeOf<string>();
      // @ts-expect-error not in the definition
      parameter(definition, (value) => value.prot);
    });

    it('should take the type of a getter', () => {
      expectTypeOf(
        typeOf(parameter((parameters) => parameters.strict.server.port)),
      ).toEqualTypeOf<number>();
    });
  });

  describe('ServiceContainer', () => {
    it('should type getParameter and getDependency from the registry', () => {
      expectTypeOf(container.getParameter('strict.server.port')).toEqualTypeOf<number>();
      expectTypeOf(container.getDependency(parameter('strict.hosts'))).toEqualTypeOf<string[]>();
      // @ts-expect-error unknown name
      container.getParameter('undeclared');
      // @ts-expect-error unknown key
      container.getParameter('strict.server.prot');
    });

    it('should type getParameter from a definition', () => {
      expectTypeOf(container.getParameter(definition).port).toEqualTypeOf<number>();
    });

    it('should still let the caller give the type', () => {
      expectTypeOf(container.getParameter<number>('undeclared')).toEqualTypeOf<number>();
    });

    it('should check the value of a declared parameter', () => {
      container.setParameter('strict', { server: { port: 80 }, hosts: [], tasks: {} });
      container.setParameter('undeclared', { anything: true });
      // @ts-expect-error not the declared type
      container.setParameter('strict', { server: 80 });
    });
  });
});
