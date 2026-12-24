import { defineEvent } from '@alliage/lifecycle';

import { Config } from './config.js';
import { AbstractTask } from './tasks/index.js';

export enum BUILDER_EVENTS {
  BEFORE_ALL_TASKS = '@builder/BUILDER_EVENTS/BEFORE_ALL_TASKS',
  AFTER_ALL_TASKS = '@builder/BUILDER_EVENTS/AFTER_ALL_TASKS',

  BEFORE_TASK = '@builder/BUILDER_EVENTS/BEFORE_TASK',
  AFTER_TASK = '@builder/BUILDER_EVENTS/AFTER_TASK',
}

export interface BuilderAllTasksEventPayload {
  config: Config;
  tasks: Record<string, AbstractTask>;
}

export class BuilderBeforeAllTasksEvent extends defineEvent<BuilderAllTasksEventPayload>()(
  BUILDER_EVENTS.BEFORE_ALL_TASKS,
  { writable: ['config'], frozen: ['config', 'tasks'] },
) {}

export class BuilderAfterAllTasksEvent extends defineEvent<BuilderAllTasksEventPayload>()(
  BUILDER_EVENTS.AFTER_ALL_TASKS,
  { frozen: ['config', 'tasks'] },
) {}

type TaskParams = string | number | boolean | null | undefined | TaskParams[] | { [key: string]: TaskParams };
export interface BuilderTaskEventPayload {
  task: AbstractTask;
  params: Readonly<TaskParams>;
  description: string;
}

export class BuilderBeforeTaskEvent extends defineEvent<BuilderTaskEventPayload>()(
  BUILDER_EVENTS.BEFORE_TASK,
  { writable: ['params', 'description'], frozen: ['params'] },
) {}

export class BuilderAfterTaskEvent extends defineEvent<BuilderTaskEventPayload>()(
  BUILDER_EVENTS.AFTER_TASK,
  { frozen: ['params'] },
) {}
