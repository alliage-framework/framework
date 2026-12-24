import { CommandBuilder, Arguments } from '@alliage/framework';
import { defineEvent } from '@alliage/lifecycle';
import { AbstractProcess, SIGNAL, SignalPayload } from './process.js';

export enum PROCESS_EVENTS {
  PRE_CONFIGURE = '@process-manager/PROCESS_EVENT/PRE_CONFIGURE',
  POST_CONFIGURE = '@process-manager/PROCESS_EVENT/POST_CONFIGURE',

  PRE_EXECUTE = '@process-manager/PROCESS_EVENT/PRE_EXECUTE',

  PRE_TERMINATE = '@process-manager/PROCESS_EVENT/PRE_TERMINATE',
  POST_TERMINATE = '@process-manager/PROCESS_EVENT/POST_TERMINATE',
}

export interface ConfigureEventPayload {
  process: AbstractProcess;
  config: CommandBuilder;
  env: string;
}

export class PreConfigureEvent extends defineEvent<ConfigureEventPayload>()(
  PROCESS_EVENTS.PRE_CONFIGURE,
) {}

export class PostConfigureEvent extends defineEvent<ConfigureEventPayload>()(
  PROCESS_EVENTS.POST_CONFIGURE,
) {}

export interface ExecuteEventPayload {
  process: AbstractProcess;
  args: Arguments;
  env: string;
}

export class PreExecuteEvent extends defineEvent<ExecuteEventPayload>()(
  PROCESS_EVENTS.PRE_EXECUTE,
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
  PROCESS_EVENTS.PRE_TERMINATE,
) {}

export class PostTerminateEvent extends defineEvent<TerminateEventPayload>()(
  PROCESS_EVENTS.POST_TERMINATE,
) {}
