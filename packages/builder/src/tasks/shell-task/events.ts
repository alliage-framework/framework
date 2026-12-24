import { defineEvent } from '@alliage/lifecycle';

import { CommandError } from './index.js';

export interface ShellTaskBeforeRunEventPayload {
  command: string;
}

export class ShellTaskBeforeRunEvent extends defineEvent<ShellTaskBeforeRunEventPayload>()(
  '@builder/tasks/SHELL_TASK/EVENTS/BEFORE_RUN',
  { writable: ['command'] },
) {}

export interface ShellTaskSuccessEventPayload {
  command: string;
  successOutput: string;
  errorOutput: string;
}

export class ShellTaskSuccessEvent extends defineEvent<ShellTaskSuccessEventPayload>()(
  '@builder/tasks/SHELL_TASK/EVENTS/SUCCESS',
) {}

export interface ShellTaskErrorEventPayload {
  command: string;
  error: CommandError;
}

export class ShellTaskErrorEvent extends defineEvent<ShellTaskErrorEventPayload>()(
  '@builder/tasks/SHELL_TASK/EVENTS/ERROR',
) {}
