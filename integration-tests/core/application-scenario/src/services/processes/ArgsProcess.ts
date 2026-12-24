import { Arguments, CommandBuilder } from '@alliage/framework';
import { AbstractProcess } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

import { toJSON } from '../helpers.js';

@Service('args_process')
export default class ArgsProcess extends AbstractProcess {
  getName() {
    return 'args';
  }

  configure(config: CommandBuilder) {
    config
      .setDescription('Prints its arguments')
      .addArgument('name', { describe: 'A required argument', type: 'string' })
      .addArgument('count', { describe: 'An optional argument', type: 'number', default: 2 })
      .addOption('loud', { describe: 'A flag', type: 'boolean', default: false })
      .addOption('suffix', { describe: 'An option', type: 'string', default: '!' });
  }

  async execute(args: Arguments, env: string) {
    process.stdout.write(
      toJSON({
        name: args.get('name'),
        count: args.get('count'),
        loud: args.get('loud'),
        suffix: args.get('suffix'),
        env,
        // Each level of parsing is reachable from the next one
        process: args.getParent()?.get('process'),
        script: args.getParent()?.getParent()?.get('script'),
      }),
    );
    return true;
  }
}
