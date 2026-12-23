import { describe, it, expectTypeOf } from 'vitest';

import {
  defineService,
  instanceOf,
  ParametersOf,
  service,
  ServiceDefinition,
  ServiceDependency,
  ServicesOf,
  Type,
} from '../dependencies.js';
import { ServiceContainer } from '../service-container.js';

class Logger {
  log(_message: string) {}
}
class Mailer {
  constructor(public logger: Logger) {}
}

// What a configuration definition of @alliage/config-loader looks like to ParametersOf
type MailerConfig = { readonly kind: 'config'; readonly name: 'mailer' } & {
  readonly [K in Type]?: { host: string };
};
declare const mailerConfig: MailerConfig;

class MailerModule {
  provides = [
    mailerConfig,
    defineService('app_logger', Logger),
    defineService('app_mailer', Mailer, [instanceOf(Logger)]),
  ];
}
class EmptyModule {}
// A module that lists nothing inherits the property of its base class
class UntouchedModule {
  provides: ReadonlyArray<ServiceDefinition | { readonly eventHandlers: object }> = [];
}

// What the generated alliage-modules.d.ts does in an application
declare module '../dependencies.js' {
  // prettier-ignore
  interface ServiceRegistry extends ServicesOf<MailerModule>, ServicesOf<EmptyModule>, ServicesOf<UntouchedModule>, ServicesOf<any> {}
  // prettier-ignore
  interface ParameterRegistry extends ParametersOf<MailerModule>, ParametersOf<EmptyModule>, ParametersOf<UntouchedModule>, ParametersOf<any> {}
}

const container = new ServiceContainer();

describe('di/ServiceRegistry', () => {
  it('types a service definition from its name and its class', () => {
    expectTypeOf(defineService('app_logger', Logger)).toEqualTypeOf<
      ServiceDefinition<'app_logger', Logger>
    >();
  });

  it('checks the dependencies of a service definition against its constructor', () => {
    // @ts-expect-error the constructor of Mailer requires a Logger
    defineService('app_mailer', Mailer);
    // @ts-expect-error a Mailer is not a Logger
    defineService('app_mailer', Mailer, [instanceOf(Mailer)]);
    // @ts-expect-error Logger takes no dependency
    defineService('logger', Logger, [instanceOf(Logger)]);
  });

  it('reads the services and the configurations a module provides', () => {
    expectTypeOf<ServicesOf<MailerModule>>().toEqualTypeOf<{ app_logger: Logger; app_mailer: Mailer }>();
    expectTypeOf<ParametersOf<MailerModule>>().toEqualTypeOf<{ mailer: { host: string } }>();
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    expectTypeOf<ServicesOf<EmptyModule>>().toEqualTypeOf<{}>();
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    expectTypeOf<ParametersOf<EmptyModule>>().toEqualTypeOf<{}>();
  });

  it('gives no name for a module that lists nothing or that cannot be resolved', () => {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    expectTypeOf<ServicesOf<UntouchedModule>>().toEqualTypeOf<{}>();
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    expectTypeOf<ServicesOf<any>>().toEqualTypeOf<{}>();
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    expectTypeOf<ParametersOf<any>>().toEqualTypeOf<{}>();
  });

  it('types service() from the registry', () => {
    expectTypeOf(service('app_logger')).toEqualTypeOf<ServiceDependency<Logger>>();
    expectTypeOf(service('service_container')).toEqualTypeOf<
      ServiceDependency<ServiceContainer>
    >();
    defineService('other-mailer', Mailer, [service('app_logger')]);
    // @ts-expect-error the "app_mailer" service is not a Logger
    defineService('other-mailer', Mailer, [service('app_mailer')]);
  });

  it('types getService() from the registry', () => {
    expectTypeOf(container.getService('app_mailer')).toEqualTypeOf<Mailer>();
    expectTypeOf(container.getService('service_container')).toEqualTypeOf<ServiceContainer>();
  });

  it('refuses the names that are not in the registry', () => {
    // @ts-expect-error unknown service
    service('loger');
    // @ts-expect-error unknown service
    container.getService('loger');
  });
});
