import { z } from 'zod';
import { Arguments } from '@alliage/framework';
import { ServiceContainer, instanceOf } from '@alliage/di';
import { LoggerFactory } from '@alliage/logger';
import { ConfigCompiler } from '@alliage/config-loader';
import { BuildEvent, EventManager } from '@alliage/lifecycle';
import { describe, it, expect, afterEach, vi } from 'vitest';

import { CONFIG_NAME, config } from '../config';
import { TASK_NAME, ShellTask } from '../tasks/shell-task';
import { CONFIG_TASK_NAME, ConfigTask } from '../tasks/config-task';
import { AbstractTask, TaskParamsValidationError, UnknownTaskError } from '../tasks';
import {
  BuilderBeforeAllTasksEvent,
  BuilderBeforeTaskEvent,
  BuilderAfterTaskEvent,
  BuilderAfterAllTasksEvent,
} from '../event';
import BuilderModule from '..';

describe('builder', () => {
  describe('BuilderModule', () => {
    const module = new BuilderModule();

    describe('#provides', () => {
      it('should provide its configuration', () => {
        expect(module.provides).toContain(config);
      });
    });

    describe('#getEventHandlers', () => {
      it('should listen to @lifecycle/BUILD_EVENTS/BUILD events', () => {
        expect(module.getEventHandlers()).toEqual([{ type: '@lifecycle/BUILD_EVENTS/BUILD', listener: module.handleBuild }]);
      });
    });

    describe('#registerServices', () => {
      const serviceContainer = new ServiceContainer();
      const registerServiceSpy = vi.spyOn(serviceContainer, 'registerService');

      module.provides.forEach(
          (provided) => provided.kind === 'service' && serviceContainer.register(provided),
        );

      it('should register the shell task', () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(TASK_NAME, ShellTask, [
          instanceOf(EventManager),
        ]);
      });

      it('should register the config task', () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(CONFIG_TASK_NAME, ConfigTask, [
          instanceOf(ConfigCompiler),
        ]);
      });
    });

    describe('#handlerBuild', () => {
      class DummyTask extends AbstractTask {
        getName() {
          return 'dummy_task';
        }

        getParamsSchema() {
          return z.looseObject({ test: z.string().optional() });
        }

        run() {}
      }

      const eventManager = new EventManager();
      const serviceContainer = new ServiceContainer();
      const loggers = new LoggerFactory();
      const log = vi.spyOn(loggers, 'log');
      serviceContainer.addService('event_manager', eventManager);
      serviceContainer.addService('logger_factory', loggers);
      serviceContainer.registerService('dummy_task', DummyTask);
      serviceContainer.setParameter(CONFIG_NAME, {
        tasks: [
          {
            name: 'dummy_task',
            description: 'dummy_description',
            params: {
              test: 'test_{ENV}',
            },
          },
        ],
      });

      const dummyTaskRunSpy = vi.spyOn(DummyTask.prototype, 'run');

      const beforeAllTasksHandler = vi.fn();
      const afterAllTasksHandler = vi.fn();
      const beforeTaskHandler = vi.fn();
      const afterTaskHandler = vi.fn();

      eventManager.on(BuilderBeforeAllTasksEvent, beforeAllTasksHandler);
      eventManager.on(BuilderAfterAllTasksEvent, afterAllTasksHandler);
      eventManager.on(BuilderBeforeTaskEvent, beforeTaskHandler);
      eventManager.on(BuilderAfterTaskEvent, afterTaskHandler);

      const buildEvent = new BuildEvent({
        serviceContainer,
        arguments: Arguments.create(),
        env: 'test',
      });

      afterEach(() => {
        vi.clearAllMocks();
      });

      it('should run all the tasks specified in the configuration', async () => {
        beforeAllTasksHandler.mockImplementationOnce((event: BuilderBeforeAllTasksEvent) => {
          expect(event.getConfig()).toEqual({
            tasks: [
              {
                name: 'dummy_task',
                description: 'dummy_description',
                params: {
                  test: 'test_{ENV}',
                },
              },
            ],
          });
          expect(event.getTasks()).toEqual({
            dummy_task: expect.any(DummyTask),
          });

          event.setConfig({
            tasks: [
              {
                name: 'dummy_task',
                description: 'dummy_description',
                params: {
                  test: 'test_{ENV}',
                },
              },
              {
                name: 'dummy_task',
                description: 'dummy_description2',
                params: {
                  test: 'test2_{ENV}',
                },
              },
            ],
          });
        });
        beforeTaskHandler
          .mockImplementationOnce((event: BuilderBeforeTaskEvent) => {
            expect(event.getTask()).toBeInstanceOf(DummyTask);
            expect(event.getDescription()).toEqual('dummy_description');
            expect(event.getParams()).toEqual({
              test: 'test_test',
            });

            event.setDescription('transformed_dummy_description');
          })
          .mockImplementationOnce((event: BuilderBeforeTaskEvent) => {
            expect(event.getTask()).toBeInstanceOf(DummyTask);
            expect(event.getDescription()).toEqual('dummy_description2');
            expect(event.getParams()).toEqual({
              test: 'test2_test',
            });

            event.setParams({
              test: 'transformed_test2_test',
            });
          });
        afterTaskHandler
          .mockImplementationOnce((event: BuilderAfterTaskEvent) => {
            expect(event.getTask()).toBeInstanceOf(DummyTask);
            expect(event.getDescription()).toEqual('transformed_dummy_description');
            expect(event.getParams()).toEqual({
              test: 'test_test',
            });
          })
          .mockImplementationOnce((event: BuilderAfterTaskEvent) => {
            expect(event.getTask()).toBeInstanceOf(DummyTask);
            expect(event.getDescription()).toEqual('dummy_description2');
            expect(event.getParams()).toEqual({
              test: 'transformed_test2_test',
            });
          });
        afterAllTasksHandler.mockImplementationOnce((event: BuilderAfterAllTasksEvent) => {
          expect(event.getConfig()).toEqual({
            tasks: [
              {
                name: 'dummy_task',
                description: 'dummy_description',
                params: {
                  test: 'test_{ENV}',
                },
              },
              {
                name: 'dummy_task',
                description: 'dummy_description2',
                params: {
                  test: 'test2_{ENV}',
                },
              },
            ],
          });
          expect(event.getTasks()).toEqual({
            dummy_task: expect.any(DummyTask),
          });
        });

        await module.handleBuild(buildEvent);

        expect(beforeAllTasksHandler).toHaveBeenCalledTimes(1);
        expect(beforeTaskHandler).toHaveBeenCalledTimes(2);
        expect(afterTaskHandler).toHaveBeenCalledTimes(2);
        expect(afterAllTasksHandler).toHaveBeenCalledTimes(1);

        expect(dummyTaskRunSpy).toHaveBeenCalledTimes(2);
        expect(dummyTaskRunSpy).toHaveBeenNthCalledWith(1, { test: 'test_test' });
        expect(dummyTaskRunSpy).toHaveBeenNthCalledWith(2, { test: 'transformed_test2_test' });

        // Each task is told when it starts and when it is done, with what the listeners changed
        const task = { task: 'dummy_task', description: 'transformed_dummy_description' };
        const task2 = { task: 'dummy_task', description: 'dummy_description2' };
        expect(log.mock.calls).toEqual([
          ['info', 'builder', 'Task starting', undefined, task],
          ['info', 'builder', 'Task done', undefined, { ...task, durationMs: expect.any(Number) }],
          ['info', 'builder', 'Task starting', undefined, task2],
          ['info', 'builder', 'Task done', undefined, { ...task2, durationMs: expect.any(Number) }],
        ]);
      });

      it('should not tell that a task is done when it fails', async () => {
        const error = new Error('task error');
        dummyTaskRunSpy.mockRejectedValueOnce(error);

        await expect(module.handleBuild(buildEvent)).rejects.toBe(error);

        expect(log.mock.calls.map(([, , message]) => message)).toEqual(['Task starting']);
      });

      it('should raise an error if the params schema is invalid', async () => {
        const getParamsSchemaSpy = vi
          .spyOn(DummyTask.prototype, 'getParamsSchema')
          .mockReturnValueOnce(
            z.looseObject({ test: z.number() }) as unknown as ReturnType<
              DummyTask['getParamsSchema']
            >,
          );

        let error = null;
        try {
          await module.handleBuild(buildEvent);
        } catch (e) {
          error = e as TaskParamsValidationError;
        }

        expect(error).toBeInstanceOf(TaskParamsValidationError);
        expect(error?.message).toEqual('Invalid params for dummy_task build task');
        expect(error?.taskName).toEqual('dummy_task');
        expect(error?.errors).toEqual([
          expect.objectContaining({ code: 'invalid_type', expected: 'number', path: ['test'] }),
        ]);

        expect(beforeAllTasksHandler).toHaveBeenCalledTimes(1);
        expect(beforeTaskHandler).not.toHaveBeenCalled();
        expect(afterTaskHandler).not.toHaveBeenCalled();
        expect(afterAllTasksHandler).not.toHaveBeenCalled();
        expect(dummyTaskRunSpy).not.toHaveBeenCalled();

        getParamsSchemaSpy.mockRestore();
      });

      it('should throw an error is a task specified in the config does not exist', async () => {
        const serviceContainerWithoutTask = new ServiceContainer();
        serviceContainerWithoutTask.addService('event_manager', eventManager);
        serviceContainerWithoutTask.addService('logger_factory', loggers);
        serviceContainerWithoutTask.setParameter(CONFIG_NAME, {
          tasks: [
            {
              name: 'dummy_task',
              description: 'dummy_description',
              params: {},
            },
          ],
        });

        let error = null;
        try {
          await module.handleBuild(
            new BuildEvent({
              serviceContainer: serviceContainerWithoutTask,
              arguments: Arguments.create(),
              env: 'test',
            }),
          );
        } catch (e) {
          error = e as UnknownTaskError;
        }

        expect(error).toBeInstanceOf(UnknownTaskError);
        expect(error?.message).toEqual(
          'Unknown build task "dummy_task". Available build tasks: [""]',
        );

        expect(beforeAllTasksHandler).toHaveBeenCalledTimes(1);
        expect(beforeTaskHandler).not.toHaveBeenCalled();
        expect(afterTaskHandler).not.toHaveBeenCalled();
        expect(afterAllTasksHandler).not.toHaveBeenCalled();
      });
    });
  });
}); 