import { describe, it } from 'vitest';
import { allInstancesOf, instanceOf, parameter } from '@alliage/di';

import { Service } from '../index.js';

abstract class AbstractLogger {
  abstract log(message: string): void;
}
class Mailer {
  send() {}
}

describe('service-loader/decorators/types', () => {
  describe('Service', () => {
    it('should accept a list matching the parameters of the constructor', () => {
      @Service('no_dependency')
      class NoDependency {}

      @Service('notifier', [parameter('environment'), instanceOf(AbstractLogger), allInstancesOf(Mailer)])
      class Notifier {
        constructor(
          public prefix: string,
          public logger: AbstractLogger,
          public mailers: Mailer[],
          public retries?: number,
        ) {}
      }

      @Service('child', [instanceOf(Mailer)])
      class Child extends AbstractLogger {
        constructor(public mailer: Mailer) {
          super();
        }
        log() {}
      }

      return [NoDependency, Notifier, Child];
    });

    it('should reject a wrong count', () => {
      // @ts-expect-error the dependencies are missing
      @Service('missing_all')
      class MissingAll {
        constructor(public prefix: string) {}
      }

      // @ts-expect-error the logger is missing
      @Service('missing_one', [parameter('environment')])
      class MissingOne {
        constructor(
          public prefix: string,
          public logger: AbstractLogger,
        ) {}
      }

      // @ts-expect-error the constructor has one parameter
      @Service('too_many', [parameter('environment'), instanceOf(AbstractLogger)])
      class TooMany {
        constructor(public prefix: string) {}
      }

      // @ts-expect-error the constructor has no parameter
      @Service('too_many_for_none', [parameter('environment')])
      class TooManyForNone {}

      return [MissingAll, MissingOne, TooMany, TooManyForNone];
    });

    it('should reject a wrong order', () => {
      // @ts-expect-error the logger and the prefix are swapped
      @Service('wrong_order', [instanceOf(AbstractLogger), parameter('environment')])
      class WrongOrder {
        constructor(
          public prefix: string,
          public logger: AbstractLogger,
        ) {}
      }

      return [WrongOrder];
    });

    it('should reject a wrong type', () => {
      // @ts-expect-error a Mailer is not an AbstractLogger
      @Service('wrong_type', [instanceOf(Mailer)])
      class WrongType {
        constructor(public logger: AbstractLogger) {}
      }

      // @ts-expect-error an array where one instance is expected
      @Service('wrong_cardinality', [allInstancesOf(Mailer)])
      class WrongCardinality {
        constructor(public mailer: Mailer) {}
      }

      return [WrongType, WrongCardinality];
    });
  });
});
