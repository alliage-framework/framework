import { Arguments, CommandBuilder } from '@alliage/framework';
import { AbstractProcess, SIGNAL, SignalPayload } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

/**
 * Ends in each of the ways a process can end
 */
@Service('exit_process')
export default class ExitProcess extends AbstractProcess {
  private timer?: NodeJS.Timeout;

  getName() {
    return 'exit';
  }

  configure(config: CommandBuilder) {
    config.addArgument('mode', {
      describe: 'How the process ends',
      type: 'string',
      choices: ['success', 'failure', 'throw', 'uncaught', 'rejection', 'wait'],
    });
  }

  async execute(args: Arguments) {
    // Keeps the process alive until it is shut down
    this.timer = setInterval(() => {}, 1000);

    switch (args.get('mode')) {
      case 'success':
        return true;
      case 'failure':
        return false;
      case 'throw':
        throw new Error('thrown by execute');
      case 'uncaught':
        setTimeout(() => {
          throw new Error('thrown later');
        });
        break;
      case 'rejection':
        Promise.reject(new Error('rejected later'));
        break;
      default:
        // The test sends the signal to this process itself, whatever wraps it
        process.stdout.write(`waiting ${process.pid}\n`);
    }
    return this.waitToBeShutdown();
  }

  async terminate(_args: Arguments, _env: string, signal: SIGNAL, payload: SignalPayload) {
    clearInterval(this.timer);
    const error = payload.error ?? payload.reason;
    process.stdout.write(
      `terminate: ${signal}${error instanceof Error ? ` (${error.message})` : ''}\n`,
    );
  }
}
