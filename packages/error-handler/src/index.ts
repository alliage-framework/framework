import chalk from 'chalk';
import { ServiceContainer } from '@alliage/di';
import { AbstractModule, Arguments, PrimitiveContainer } from '@alliage/framework';
import { LoggerFactory } from '@alliage/logger';

const EXCLUDED_PROPERTIES = ['message', 'stack'];
const SCOPE = 'error-handler';

export default class ErrorHandlerModule extends AbstractModule {
  getKernelEventHandlers() {
    return {
      init: this.handleInit,
    };
  }

  displayError = (error: unknown) => {
    if (error instanceof Error) {
      const errorType = (error.constructor && error.constructor.name) || 'Error';
      const message = error.message || 'An unknown error occured';
      console.error(chalk.white.bgRed(`${chalk.underline.bold(errorType)}: ${message}`));

      Object.getOwnPropertyNames(error)
        .filter((p: string) => !EXCLUDED_PROPERTIES.includes(p))
        .forEach((p: string) => {
          console.error(chalk.blue.underline(`${p}:`));
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          console.error((error as any)[p], '\n');
        });
      console.error(chalk.blue.underline('stack trace:'));
      console.error(error.stack);
    } else {
      // Anything can be thrown: it is still the reason why the process fails
      console.error(chalk.white.bgRed('An uncaught value was thrown:'));
      console.error(error);
    }
  };

  /**
   * Logged like everything else when the logger can write it. Otherwise (it is not configured
   * yet, or the level is disabled) the error is displayed: a process never fails without a reason
   */
  handleError = (container: PrimitiveContainer, error: unknown) => {
    const [loggers] = container
      .get<ServiceContainer>('service_container')
      .getAllInstancesOf(LoggerFactory);
    if (loggers?.isConfigured() && loggers.isLevelEnabled('fatal', SCOPE)) {
      loggers.getLogger(SCOPE).fatal('Uncaught error', { error });
    } else {
      this.displayError(error);
    }
  };

  handleInit = (_args: Arguments, _env: string, container: PrimitiveContainer) => {
    if (container.get<boolean>('is_main_script') === true) {
      const handleError = (error: unknown) => {
        this.handleError(container, error);
        // Listening to these events stops Node.js from ending with a failure by itself
        process.exitCode = 1;
      };
      process.on('unhandledRejection', handleError);
      process.on('uncaughtException', handleError);
    }
  };
}
