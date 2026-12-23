import chalk from 'chalk';
import { AbstractModule, Arguments, PrimitiveContainer } from '@alliage/framework';

const EXCLUDED_PROPERTIES = ['message', 'stack'];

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
    }
  };

  handleInit = (_args: Arguments, _env: string, container: PrimitiveContainer) => {
    if (container.get<boolean>('is_main_script') === true) {
      const handleError = (error: unknown) => {
        this.displayError(error);
        // Listening to these events stops Node.js from ending with a failure by itself
        process.exitCode = 1;
      };
      process.on('unhandledRejection', handleError);
      process.on('uncaughtException', handleError);
    }
  };
}
