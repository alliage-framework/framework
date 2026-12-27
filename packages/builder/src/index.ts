import { AbstractLifeCycleAwareModule, BuildEvent, EventManager, on } from '@alliage/lifecycle';

import { defineService, instanceOf } from '@alliage/di';
import { LoggerFactory } from '@alliage/logger';
import { ConfigCompiler } from '@alliage/config-loader';

import { config as moduleConfig } from './config.js';
import { AbstractTask, validateParams, UnknownTaskError } from './tasks/index.js';
import { EnvInjectable, injectEnvironment } from './helpers.js';
import {
  BuilderBeforeAllTasksEvent,
  BuilderAfterAllTasksEvent,
  BuilderBeforeTaskEvent,
  BuilderAfterTaskEvent,
} from './event.js';
import { TASK_NAME, ShellTask } from './tasks/shell-task/index.js';
import { CONFIG_TASK_NAME, ConfigTask } from './tasks/config-task/index.js';

export default class BuilderModule extends AbstractLifeCycleAwareModule {
  provides = [
    moduleConfig,
    defineService(TASK_NAME, ShellTask, [instanceOf(EventManager)]),
    defineService(CONFIG_TASK_NAME, ConfigTask, [instanceOf(ConfigCompiler)]),
  ];

  getEventHandlers() {
    return [on(BuildEvent, this.handleBuild)];
  }

  handleBuild = async (event: BuildEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);
    const log = serviceContainer.getInstanceOf(LoggerFactory).getLogger('builder');

    const beforeAllTasksEvent = await eventManager.emit(
      new BuilderBeforeAllTasksEvent({
        config: serviceContainer.getParameter(moduleConfig),
        tasks: serviceContainer.getAllInstancesOf(AbstractTask).reduce(
          (tasksMap: { [key: string]: AbstractTask }, task) => ({
            ...tasksMap,
            [task.getName()]: task,
          }),
          {},
        ),
      }),
    );
    const config = beforeAllTasksEvent.getConfig();
    const tasks = beforeAllTasksEvent.getTasks();

    for (const taskData of beforeAllTasksEvent.getConfig().tasks) {
      const task = tasks[taskData.name];
      if (!task) {
        throw new UnknownTaskError(taskData.name, Object.keys(tasks));
      }

      validateParams(task.getName(), task.getParamsSchema(), taskData.params);

      const beforeTask = await eventManager.emit(
        new BuilderBeforeTaskEvent({
          task,
          params: injectEnvironment(event.getEnv(), taskData.params as EnvInjectable),
          description: taskData.description,
        }),
      );
      const params = beforeTask.getParams();
      const description = beforeTask.getDescription();

      const startedAt = Date.now();
      log.info('Task starting', { task: task.getName(), description });

      // A task that fails is not caught: the error ends the build, and tells what failed
      await task.run(params);

      log.info('Task done', {
        task: task.getName(),
        description,
        durationMs: Date.now() - startedAt,
      });

      await eventManager.emit(new BuilderAfterTaskEvent({ task, params, description }));
    }
    await eventManager.emit(new BuilderAfterAllTasksEvent({ config, tasks }));
  };
}

export * from './config.js';
export * from './event.js';
export * from './tasks/index.js';
