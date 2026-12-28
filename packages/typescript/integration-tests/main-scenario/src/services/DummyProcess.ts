import { Arguments, CommandBuilder } from '@alliage/framework';
import { AbstractProcess, SIGNAL, SignalPayload } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';
import { parameter, service } from '@alliage/di';

import Formatter from './Formatter.js';

// "formatter" is a service of this application: its name is typed by the declaration file
// the service loader writes
@Service('dummy_process', [parameter('parameters.welcomeMessage'), service('formatter')])
export default class DummyProcess extends AbstractProcess {
  private welcomeMessage: string;

  private formatter: Formatter;

  constructor(welcomeMessage: string, formatter: Formatter) {
    super();
    this.welcomeMessage = welcomeMessage;
    this.formatter = formatter;
  }

  getName() {
    return 'dummy-process';
  }

  configure(builder: CommandBuilder) {
    builder
      .addArgument('argument', {
        type: 'string',
        describe: "command's argument",
      })
      .setDescription('Runs a dummy process');
  }

  execute(args: Arguments, env: string) {
    process.stdout.write(`${this.formatter.format([this.welcomeMessage, args.get('argument'), env])}\n`);
    setTimeout(() => {
      process.stdout.write('about to shut down...\n');
      this.shutdown(true);
    }, 1000);
    return this.waitToBeShutdown();
  }

  async terminate(_args: Arguments, _env: string, signal: SIGNAL, _payload: SignalPayload) {
    process.stdout.write(`shutting down with signal: ${signal}\n`);
  }
}
