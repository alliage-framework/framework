import { CommandBuilder, Arguments } from '@alliage/framework';
import { defineEvent } from '@alliage/lifecycle';
import { AbstractProcess, SIGNAL, SignalPayload } from './process.js';

export interface ConfigureEventPayload {
  process: AbstractProcess;
  config: CommandBuilder;
  env: string;
}

export class PreConfigureEvent extends defineEvent<ConfigureEventPayload>()(
  '@process-manager/PROCESS_EVENT/PRE_CONFIGURE',
) {}

export class PostConfigureEvent extends defineEvent<ConfigureEventPayload>()(
  '@process-manager/PROCESS_EVENT/POST_CONFIGURE',
) {}

export interface ExecuteEventPayload {
  process: AbstractProcess;
  args: Arguments;
  env: string;
}

export class PreExecuteEvent extends defineEvent<ExecuteEventPayload>()(
  '@process-manager/PROCESS_EVENT/PRE_EXECUTE',
  { writable: ['process'] },
) {}

export interface TerminateEventPayload {
  process: AbstractProcess;
  args: Arguments;
  signal: SIGNAL;
  signalPayload: SignalPayload;
  env: string;
}

export class PreTerminateEvent extends defineEvent<TerminateEventPayload>()(
  '@process-manager/PROCESS_EVENT/PRE_TERMINATE',
) {}

export class PostTerminateEvent extends defineEvent<TerminateEventPayload>()(
  '@process-manager/PROCESS_EVENT/POST_TERMINATE',
) {}
