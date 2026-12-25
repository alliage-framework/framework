import * as cp from 'child_process';

import {
  AbstractModule,
  Arguments,
  ArgumentsParser,
  CommandBuilder,
  PrimitiveContainer,
} from '@alliage/framework';
import { ServiceContainer, defineService, instanceOf } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';

import { getModulePath } from './helpers.js';
import { TypeScriptTask } from './tasks/typescript-task/index.js';

const TYPESCRIPT_RUNTIME = 'tsx/cli';
export default class TypeScriptModule extends AbstractModule {
  provides = [defineService('typescript_task', TypeScriptTask, [instanceOf(EventManager)])];

  public getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (args: Arguments, env: string, container: PrimitiveContainer) => {
    const parsedArgs = await ArgumentsParser.parse(
      CommandBuilder.create()
        .addOption('use-typescript', {
          describe: 'Runs command through TypeScript interpreter',
          type: 'boolean',
        })
        .addOption('ts-services-basepath', {
          describe:
            'Base path used for service loading when running through TypeScript interpreter',
          type: 'string',
          default: 'src',
        })
        .addOption('ts-project', {
          describe: 'Configuration file used when running through TypeScript interpreter',
          type: 'string',
          default: 'tsconfig.json',
        })
        .addOption('watch', {
          describe: 'Whether or not the process should be restarted if a change occurs',
          type: 'boolean',
        }),
      args,
    );

    const useTS = parsedArgs.get<boolean>('use-typescript');
    const watch = parsedArgs.get<boolean>('watch');
    // if the --use-typescript option has been used
    if (useTS) {
      const scriptPath = process.argv[1]; // alliage-script path
      const scriptArgs = [
        getModulePath(TYPESCRIPT_RUNTIME),
        ...(watch ? ['watch'] : []),
        `--tsconfig=${parsedArgs.get('ts-project')}`,
        scriptPath,
        args.get('script'),
        ...parsedArgs.getRemainingArgs(),
        `--env=${env}`,
      ];
      // Re-execute the initial command but through the TypeScript runtime this time, without a
      // shell: it would interpret what the arguments contain
      const { error, status } = cp.spawnSync(
        process.execPath,
        scriptArgs,
        {
          stdio: 'inherit',
          env: {
            ...process.env,
            // This env variable is meant to be used in the config/services.yaml file
            // in order to load services from the 'src' folder instead of the 'dist' folder
            // in dev mode
            ALLIAGE_TS_SERVICES_BASEPATH: parsedArgs.get('ts-services-basepath'),
          },
        },
      );
      if (error) {
        // The command did not even start: nothing else says why. The logger cannot: this
        // process ends before any service exists
        console.error(error);
      }
      // No status when the command was ended by a signal
      process.exit(error ? 1 : (status ?? 1));
    }
    container.get<ServiceContainer>('service_container').register(this.provides[0]);
  };
}

export * from './tasks/index.js';
