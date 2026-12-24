import { ArgumentParserValidationError, Arguments, ArgumentsParser, CommandBuilder } from '@alliage/framework';

import { AbstractLifeCycleAwareModule, EventManager, RunEvent, on } from '@alliage/lifecycle';

import { AbstractProcess, SIGNAL, SignalPayload, SUCCESSFUL_SIGNALS } from './process.js';
import {
  PreConfigureEvent,
  PostConfigureEvent,
  PreExecuteEvent,
  PreTerminateEvent,
  PostTerminateEvent,
} from './events.js';

export default class ProcessManagerModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [on(RunEvent, this.handleRun)];
  }

  handleRun = async (event: RunEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    const processes = serviceContainer
      .getAllInstancesOf(AbstractProcess)
      .reduce(
        (acc, process) => acc.set(process.getName(), process),
        new Map<string, AbstractProcess>(),
      );

    let parsedArgs: Arguments;
    try {
      parsedArgs = await ArgumentsParser.parse(
        CommandBuilder.create()
          .setDescription('Runs a process')
        .addArgument('process', {
          describe: 'The process to run',
          type: 'string',
          choices: [...processes.keys()],
        }),
        event.getArguments(),
        { exitOnFailure: false },
      );
    } catch (error) {
      if (error instanceof ArgumentParserValidationError) {
        console.error(error.help);
        process.exit(1);
        return;
        // This case is not simulatable
        /* v8 ignore next 3 */
      }
      throw error;
    }

    const processName = parsedArgs.get('process');
    const currentProcess = <AbstractProcess>processes.get(processName);

    const config = CommandBuilder.create();
    const env = event.getEnv();
    await eventManager.emit(new PreConfigureEvent({ process: currentProcess, config, env }));
    currentProcess.configure(config);
    await eventManager.emit(new PostConfigureEvent({ process: currentProcess, config, env }));

    const processArgs = await ArgumentsParser.parse(config, parsedArgs);

    const preExecuteEvent = await eventManager.emit(
      new PreExecuteEvent({ process: currentProcess, args: processArgs, env }),
    );
    const computedProcess = preExecuteEvent.getProcess();

    let isStopping = false;
    const handleStop = async (signal: SIGNAL, payload: SignalPayload) => {
      // The process is terminated once: a second signal must not start it over
      if (isStopping) {
        return;
      }
      isStopping = true;
      let exitCode = SUCCESSFUL_SIGNALS.includes(signal) ? 0 : 1;
      try {
        const terminatePayload = {
          process: computedProcess,
          args: processArgs,
          signal,
          signalPayload: payload,
          env,
        };
        await eventManager.emit(new PreTerminateEvent(terminatePayload));
        await computedProcess.terminate(processArgs, env, signal, payload);
        await eventManager.emit(new PostTerminateEvent(terminatePayload));
      } catch (error) {
        // Nothing else would end the process: the error would come back here and be ignored
        console.error(error);
        exitCode = 1;
      }
      process.exit(exitCode);
    };
    process.on('SIGINT', () => handleStop(SIGNAL.SIGINT, {}));
    process.on('SIGTERM', () => handleStop(SIGNAL.SIGTERM, {}));
    process.on('uncaughtException', (error: Error) =>
      handleStop(SIGNAL.UNCAUGHT_EXCEPTION, { error }),
    );
    process.on('unhandledRejection', (reason, promise: Promise<unknown>) =>
      handleStop(SIGNAL.UNHANDLED_REJECTION, { reason, promise }),
    );

    const result = await computedProcess.execute(processArgs, env);
    await handleStop(result ? SIGNAL.SUCCESS_SHUTDOWN : SIGNAL.FAILURE_SHUTDOWN, {});
  };
}

export * from './events.js';
export * from './process.js';
