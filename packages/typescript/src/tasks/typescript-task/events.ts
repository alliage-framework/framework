import { ShellTask } from '@alliage/builder';
import { defineEvent } from '@alliage/lifecycle';

export enum TASK_EVENTS {
  BEFORE_RUN = '@typescript/TASK_EVENTS/BEFORE_RUN',
  AFTER_RUN = '@typescript/TASK_EVENTS/AFTER_RUN',
}

export interface RunEventPayload {
  tscPath: string;
  projectPath: string;
  shellTask: ShellTask;
  command: string;
}

export class BeforeRunEvent extends defineEvent<RunEventPayload>()(TASK_EVENTS.BEFORE_RUN, {
  writable: ['shellTask', 'command'],
}) {}

export class AfterRunEvent extends defineEvent<RunEventPayload>()(TASK_EVENTS.AFTER_RUN) {}
