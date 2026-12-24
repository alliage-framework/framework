import { ShellTask } from '@alliage/builder';
import { defineEvent } from '@alliage/lifecycle';

export interface RunEventPayload {
  tscPath: string;
  projectPath: string;
  shellTask: ShellTask;
  command: string;
}

export class BeforeRunEvent extends defineEvent<RunEventPayload>()('@typescript/TASK_EVENTS/BEFORE_RUN', {
  writable: ['shellTask', 'command'],
}) {}

export class AfterRunEvent extends defineEvent<RunEventPayload>()('@typescript/TASK_EVENTS/AFTER_RUN') {}
