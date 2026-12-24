import { defineEvent } from '@alliage/lifecycle';

import { CommandError } from './index.js';

export enum BUILDER_SHELL_TASK_EVENTS {
  BEFORE_RUN = '@builder/tasks/SHELL_TASK/EVENTS/BEFORE_RUN',
  SUCCESS = '@builder/tasks/SHELL_TASK/EVENTS/SUCCESS',
  ERROR = '@builder/tasks/SHELL_TASK/EVENTS/ERROR',
}

export interface ShellTaskBeforeRunEventPayload {
  command: string;
}

export class ShellTaskBeforeRunEvent extends defineEvent<ShellTaskBeforeRunEventPayload>()(
  BUILDER_SHELL_TASK_EVENTS.BEFORE_RUN,
  { writable: ['command'] },
) {}

export interface ShellTaskSuccessEventPayload {
  command: string;
  successOutput: string;
  errorOutput: string;
}

export class ShellTaskSuccessEvent extends defineEvent<ShellTaskSuccessEventPayload>()(
  BUILDER_SHELL_TASK_EVENTS.SUCCESS,
) {}

export interface ShellTaskErrorEventPayload {
  command: string;
  error: CommandError;
}

export class ShellTaskErrorEvent extends defineEvent<ShellTaskErrorEventPayload>()(
  BUILDER_SHELL_TASK_EVENTS.ERROR,
) {}
