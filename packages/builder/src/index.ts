import {
  AbstractLifeCycleAwareModule,
  BUILD_EVENTS,
  LifeCycleBuildEvent,
} from '@alliage/lifecycle';
import { CONFIG_EVENTS, loadConfig, validators } from '@alliage/config-loader';

import { Constructor, service, ServiceContainer } from '@alliage/di';

import { CONFIG_NAME, schema, Config } from './config.js';
import { AbstractTask, validateParams, UnknownTaskError } from './tasks/index.js';
import { EnvInjectable, injectEnvironment } from './helpers.js';
import {
  BuilderBeforeAllTasksEvent,
  BuilderAfterAllTasksEvent,
  BuilderBeforeTaskEvent,
  BuilderAfterTaskEvent,
} from './event.js';
import { TASK_NAME, ShellTask } from './tasks/shell-task/index.js';

declare module '@alliage/di' {
  interface ServiceRegistry {
    [TASK_NAME]: ShellTask;
  }
}

export default class BuilderModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return {
      [CONFIG_EVENTS.LOAD]: loadConfig(CONFIG_NAME, validators.zod(schema)),
      [BUILD_EVENTS.BUILD]: this.handleBuild,
    };
  }

  registerServices(serviceContainer: ServiceContainer) {
    serviceContainer.registerService(TASK_NAME, ShellTask, [service('event_manager')]);
  }

  handleBuild = async (event: LifeCycleBuildEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getService('event_manager');

    const beforeAllTasksEvent = new BuilderBeforeAllTasksEvent(
      serviceContainer.getParameter<Config>(CONFIG_NAME),
      serviceContainer.getAllInstancesOf<AbstractTask>(AbstractTask as Constructor).reduce(
        (tasksMap: { [key: string]: AbstractTask }, task) => ({
          ...tasksMap,
          [task.getName()]: task,
        }),
        {},
      ),
    );
    await eventManager.emit(beforeAllTasksEvent.getType(), beforeAllTasksEvent);
    const config = beforeAllTasksEvent.getConfig();
    const tasks = beforeAllTasksEvent.getTasks();

    for (const taskData of beforeAllTasksEvent.getConfig().tasks) {
      const task = tasks[taskData.name];
      if (!task) {
        throw new UnknownTaskError(taskData.name, Object.keys(tasks));
      }

      validateParams(task.getName(), task.getParamsSchema(), taskData.params);

      const beforeTask = new BuilderBeforeTaskEvent(
        task,
        injectEnvironment(event.getEnv(), taskData.params as EnvInjectable),
        taskData.description,
      );

      await eventManager.emit(beforeTask.getType(), beforeTask);
      const params = beforeTask.getParams();
      const description = beforeTask.getDescription();

      process.stdout.write(`Running task: ${description}...\n`);

      await task.run(params);

      await eventManager.emit(...BuilderAfterTaskEvent.getParams(task, params, description));
    }
    await eventManager.emit(...BuilderAfterAllTasksEvent.getParams(config, tasks));
  };
}

export * from './config.js';
export * from './event.js';
export * from './tasks/index.js';
