import chalk from 'chalk';
import { ServiceContainer } from '@alliage/di';
import { Arguments, PrimitiveContainer } from '@alliage/framework';
import { LoggerFactory } from '@alliage/logger';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi, MockInstance } from 'vitest';
import ErrorHandlerModule from '..';

describe('error-handler', () => {
  describe('ErrorHandlerModule', () => {
    const module = new ErrorHandlerModule();

    describe('#getKernelEventHandlers', () => {
      it('should listen to the init event', () => {
        expect(module.getKernelEventHandlers()).toEqual({
          init: module.handleInit,
        });
      });
    });

    describe('#handleInit', () => {
      class DummyError extends Error {
        public additionalProperty1 = 42;

        public additionalProperty2 = { foo: 'bar' };
      }

      let consoleErrorMock: MockInstance;
      const serviceContainer = new ServiceContainer();

      beforeAll(async () => {
        await module.handleInit(
          Arguments.create(),
          'test',
          new PrimitiveContainer({ is_main_script: true, service_container: serviceContainer }),
        );
      });

      beforeEach(() => {
        consoleErrorMock = vi.spyOn(console, 'error').mockImplementation(() => {});
      });

      afterEach(() => {
        consoleErrorMock.mockRestore();
        // The handlers make the process fail: this one is the test runner
        process.exitCode = undefined;
      });

      it.each([
        ['unhandled exception', () => process.emit('uncaughtException', new Error('error'))],
        [
          'unhandled rejection',
          () => process.emit('unhandledRejection', new Error('error'), Promise.resolve()),
        ],
      ])('should make the process end with a failure in case of %s', (_, emit) => {
        emit();

        expect(process.exitCode).toEqual(1);
      });

      it('should display an error gracefully in case of unhandled exception', () => {
        process.emit('uncaughtException', new DummyError('A dummy error occured'));

        expect(consoleErrorMock).toBeCalledTimes(7);
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          1,
          chalk.white.bgRed(`${chalk.underline.bold('DummyError')}: A dummy error occured`),
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          2,
          chalk.blue.underline('additionalProperty1:'),
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(3, 42, '\n');
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          4,
          chalk.blue.underline('additionalProperty2:'),
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          5,
          {
            foo: 'bar',
          },
          '\n',
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(6, chalk.blue.underline('stack trace:'));
        expect(consoleErrorMock).toHaveBeenNthCalledWith(7, expect.anything());
      });

      it('should display an error gracefully in case of unhandled rejection', () => {
        process.emit(
          'unhandledRejection',
          new DummyError('A dummy error occured'),
          Promise.resolve(),
        );

        expect(consoleErrorMock).toBeCalledTimes(7);
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          1,
          chalk.white.bgRed(`${chalk.underline.bold('DummyError')}: A dummy error occured`),
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          2,
          chalk.blue.underline('additionalProperty1:'),
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(3, 42, '\n');
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          4,
          chalk.blue.underline('additionalProperty2:'),
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          5,
          {
            foo: 'bar',
          },
          '\n',
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(6, chalk.blue.underline('stack trace:'));
        expect(consoleErrorMock).toHaveBeenNthCalledWith(7, expect.anything());
      });

      it('should display what was thrown if it is not an instance of "Error"', () => {
        process.emit('uncaughtException', ({ reason: 'thrown' } as unknown) as Error);

        expect(consoleErrorMock).toBeCalledTimes(2);
        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          1,
          chalk.white.bgRed('An uncaught value was thrown:'),
        );
        expect(consoleErrorMock).toHaveBeenNthCalledWith(2, { reason: 'thrown' });
      });

      it('should display a generic name if the Error has no constructor', () => {
        const UnknownError = function(this: unknown, message: string) {
          return Error.call(this, message);
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const error = new (UnknownError as any)('this error has no name');
        error.constructor = undefined;

        process.emit('uncaughtException', error);

        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          1,
          chalk.white.bgRed(`${chalk.underline.bold('Error')}: this error has no name`),
        );
      });

      it('should display a generic name if the Error has no name', () => {
        const UnknownError = function(this: unknown, message: string) {
          return Error.call(this, message);
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const error = new (UnknownError as any)('this error has no name');

        process.emit('uncaughtException', error);

        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          1,
          chalk.white.bgRed(`${chalk.underline.bold('Error')}: this error has no name`),
        );
      });

      it('should display a generic message if the Error has no message', () => {
        process.emit('uncaughtException', new Error(''));

        expect(consoleErrorMock).toHaveBeenNthCalledWith(
          1,
          chalk.white.bgRed(`${chalk.underline.bold('Error')}: An unknown error occured`),
        );
      });

      describe('with a logger', () => {
        const loggers = new LoggerFactory();
        const log = vi.spyOn(loggers, 'log');
        const error = new DummyError('A dummy error occured');
        const configure = (level: 'info' | 'silent') =>
          loggers.configure({ level, scopes: {}, fields: {}, redact: [], transports: [] }, [], []);

        beforeAll(() => {
          serviceContainer.addService('logger_factory', loggers);
        });

        afterEach(() => {
          log.mockClear();
        });

        it('should display the error as long as the logger is not configured', () => {
          process.emit('uncaughtException', error);

          expect(consoleErrorMock).toBeCalledTimes(7);
          expect(log).not.toHaveBeenCalled();
          expect(process.exitCode).toEqual(1);
        });

        it.each([
          ['unhandled exception', () => process.emit('uncaughtException', error)],
          ['unhandled rejection', () => process.emit('unhandledRejection', error, Promise.resolve())],
        ])('should log the error once the logger is configured in case of %s', (_, emit) => {
          configure('info');

          emit();

          expect(log.mock.calls).toEqual([
            ['fatal', 'error-handler', 'Uncaught error', undefined, { error }],
          ]);
          expect(consoleErrorMock).not.toHaveBeenCalled();
          expect(process.exitCode).toEqual(1);
        });

        it('should display the error when the logger would drop it', () => {
          configure('silent');

          process.emit('uncaughtException', error);

          expect(consoleErrorMock).toBeCalledTimes(7);
          expect(log).not.toHaveBeenCalled();
          expect(process.exitCode).toEqual(1);
        });
      });

      it('should not listen to errors if the script is a subscript', async () => {
        const onMock = vi.spyOn(process, 'on');
        const moduleInSubscript = new ErrorHandlerModule();

        await moduleInSubscript.handleInit(
          Arguments.create(),
          'test',
          new PrimitiveContainer({ is_main_script: false }),
        );

        expect(onMock).not.toHaveBeenCalled();

        onMock.mockRestore();
      });
    });
  });
}); 