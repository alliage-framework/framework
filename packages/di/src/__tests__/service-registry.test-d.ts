import { service, ServiceContainer, ServiceDependency } from '../index.js';

class Logger {
  log(_message: string) {}
}
class Mailer {
  send(_to: string) {}
}

declare module '../dependencies.js' {
  interface ServiceRegistry {
    logger: Logger;
  }
}

const container = new ServiceContainer();

describe('di/ServiceRegistry', () => {
  it('types service() from the registry', () => {
    expectTypeOf(service('logger')).toEqualTypeOf<ServiceDependency<Logger>>();
    expectTypeOf(service('service_container')).toEqualTypeOf<
      ServiceDependency<ServiceContainer>
    >();
  });

  it('keeps service() open to the names that are not in the registry', () => {
    expectTypeOf(service('unregistered')).toEqualTypeOf<ServiceDependency<any>>();
    expectTypeOf(service<Mailer>('unregistered')).toEqualTypeOf<ServiceDependency<Mailer>>();
  });

  it('types getService() from the registry', () => {
    expectTypeOf(container.getService('logger')).toEqualTypeOf<Logger>();
    expectTypeOf(container.getService('service_container')).toEqualTypeOf<ServiceContainer>();
  });

  it('keeps getService() open to the names that are not in the registry', () => {
    expectTypeOf(container.getService('unregistered')).toEqualTypeOf<object>();
    expectTypeOf(container.getService<Mailer>('unregistered')).toEqualTypeOf<Mailer>();
    // The type the caller gives still wins, as before the registry existed
    expectTypeOf(container.getService<Mailer>('logger')).toEqualTypeOf<Mailer>();
  });

  it('checks what a name of the registry is registered with', () => {
    container.registerService('logger', Logger);
    container.addService('logger', new Logger());
    // @ts-expect-error Mailer is not the type the registry gives to "logger"
    container.registerService('logger', Mailer);
    // @ts-expect-error Mailer is not the type the registry gives to "logger"
    container.addService('logger', new Mailer());
  });

  it('accepts anything under a name that is not in the registry', () => {
    container.registerService('unregistered', Mailer);
    container.addService('unregistered', new Mailer());
    container.registerService('dynamic' as string, Mailer);
  });
});
