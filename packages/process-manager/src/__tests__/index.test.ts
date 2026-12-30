import { describe, it, expect, beforeEach, afterEach, afterAll, vi, MockInstance } from 'vitest';

import { Arguments, CommandBuilder } from '@alliage/framework';

import { ServiceContainer } from '@alliage/di';
import { EventManager, PostRunEvent, RunEvent } from '@alliage/lifecycle';
import { LoggerFactory } from '@alliage/logger';

import { AbstractProcess, SignalPayload, SIGNAL } from '../process';
import ProcessManagerModule from '..';
import {
  PreConfigureEvent,
  PostConfigureEvent,
  PreExecuteEvent,
  PreTerminateEvent,
} from '../events';
import { PostTerminateEvent } from '../events';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const originalListeners = new Map<string | symbol, ((...args: any[]) => void)[]>();

describe('process-manager', () => {
  beforeEach(() => {
    vi.spyOn(process, 'exit').mockImplementation((_code: number | undefined) => ({} as never));
    // We save all the listeners to restore them after the test
    process.eventNames().forEach((event) => {
      originalListeners.set(event, process.listeners(event as NodeJS.Signals));
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    (process.exit as unknown as MockInstance).mockRestore();
    process.removeAllListeners();
    // We restore all the listeners
    originalListeners.forEach((listeners, event) => {
      listeners.forEach((listener) => {
        process.on(event, listener);
      });
    });
    originalListeners.clear();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  describe('ProcessManagerModule', () => {
    class TestProcess extends AbstractProcess {
      getName() {
        return 'test-process';
      }

      configure(cb: CommandBuilder) {
        cb.addArgument('testArgument', {
          type: 'string',
          describe: 'Test argument',
        });
      }

      execute(_args: Arguments, _env: string) {
        return Promise.resolve(true);
      }
    }

    const module = new ProcessManagerModule();
    const serviceContainer = new ServiceContainer();
    const eventManager = new EventManager();
    const testProcess = new TestProcess();

    const configureSpy = vi.spyOn(TestProcess.prototype, 'configure');
    const executeSpy = vi.spyOn(TestProcess.prototype, 'execute');
    const terminateSpy = vi.spyOn(TestProcess.prototype, 'terminate');

    const preConfigureHandler = vi.fn();
    const postConfigureHandler = vi.fn();
    const preExecuteHandler = vi.fn();
    const preTerminateHandler = vi.fn();
    const postTerminateHandler = vi.fn();
    const postRunHandler = vi.fn();

    eventManager.on(PreConfigureEvent, preConfigureHandler);
    eventManager.on(PostConfigureEvent, postConfigureHandler);
    eventManager.on(PreExecuteEvent, preExecuteHandler);
    eventManager.on(PreTerminateEvent, preTerminateHandler);
    eventManager.on(PostTerminateEvent, postTerminateHandler);
    eventManager.on(PostRunEvent, postRunHandler);

    const loggers = new LoggerFactory();
    const log = vi.spyOn(loggers, 'log');
    const flush = vi.spyOn(loggers, 'flush');
    const logged = () => log.mock.calls.map(([level, , message, , fields]) => [level, message, fields]);

    serviceContainer.addService('test-process', testProcess);
    serviceContainer.addService('event_manager', eventManager);
    serviceContainer.addService('logger_factory', loggers);

    describe('#getEventHandlers', () => {
      it('should listen to the install event', () => {
        expect(module.getEventHandlers()).toEqual([{ type: '@lifecycle/RUN_EVENTS/RUN', listener: module.handleRun }]);
      });
    });

    describe('#handleRun', () => {
      it('should run the process corresponding to provided name in the arguments and exit successfully', async () => {
        const args = Arguments.create({}, [
          'test-process',
          'test-argument-value',
          '--pre-configure-option=test1',
          '--post-configure-option=test2',
        ]);
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: args,
          env: 'test',
        });
        const otherTestProcess = new TestProcess();

        preConfigureHandler.mockImplementationOnce((event: PreConfigureEvent) => {
          expect(event.getEnv()).toEqual('test');
          expect(event.getProcess()).toBe(testProcess);
          expect(event.getConfig()).toBeInstanceOf(CommandBuilder);

          event.getConfig().addOption('pre-configure-option', {
            type: 'string',
            describe: 'Pre configure option',
          });
        });

        postConfigureHandler.mockImplementationOnce((event: PostConfigureEvent) => {
          expect(event.getEnv()).toEqual('test');
          expect(event.getProcess()).toBe(testProcess);
          expect(event.getConfig()).toBeInstanceOf(CommandBuilder);

          event.getConfig().addOption('post-configure-option', {
            type: 'string',
            describe: 'Post configure option',
          });
        });

        preExecuteHandler.mockImplementationOnce((event: PreExecuteEvent) => {
          expect(event.getEnv()).toEqual('test');
          expect(event.getProcess()).toBe(testProcess);
          expect(event.getArgs()).toBeInstanceOf(Arguments);
          expect(
            event
              .getArgs()
              .getParent()
              ?.getParent(),
          ).toBe(args);
          expect(event.getArgs().get('testArgument')).toEqual('test-argument-value');
          expect(event.getArgs().get('pre-configure-option')).toEqual('test1');
          expect(event.getArgs().get('post-configure-option')).toEqual('test2');

          event.setProcess(otherTestProcess);
        });

        executeSpy.mockImplementationOnce(async (processArgs: Arguments, env: string) => {
          expect(processArgs.getParent()?.getParent()).toBe(args);
          expect(processArgs.get('testArgument')).toEqual('test-argument-value');
          expect(processArgs.get('pre-configure-option')).toEqual('test1');
          expect(processArgs.get('post-configure-option')).toEqual('test2');
          expect(env).toEqual('test');
          return true;
        });

        preTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getEnv()).toEqual('test');
          expect(event.getProcess()).toBe(otherTestProcess);
          expect(event.getSignal()).toEqual(SIGNAL.SUCCESS_SHUTDOWN);
          expect(event.getSignalPayload()).toEqual({});
          expect(event.getArgs()).toBeInstanceOf(Arguments);
          expect(
            event
              .getArgs()
              .getParent()
              ?.getParent(),
          ).toBe(args);
          expect(event.getArgs().get('testArgument')).toEqual('test-argument-value');
          expect(event.getArgs().get('pre-configure-option')).toEqual('test1');
          expect(event.getArgs().get('post-configure-option')).toEqual('test2');
        });

        terminateSpy.mockImplementationOnce(
          async (processArgs: Arguments, env: string, signal: SIGNAL, payload: SignalPayload) => {
            expect(processArgs.getParent()?.getParent()).toBe(args);
            expect(processArgs.get('testArgument')).toEqual('test-argument-value');
            expect(processArgs.get('pre-configure-option')).toEqual('test1');
            expect(processArgs.get('post-configure-option')).toEqual('test2');
            expect(env).toEqual('test');
            expect(signal).toEqual(SIGNAL.SUCCESS_SHUTDOWN);
            expect(payload).toEqual({});
          },
        );

        postTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getEnv()).toEqual('test');
          expect(event.getProcess()).toBe(otherTestProcess);
          expect(event.getSignal()).toEqual(SIGNAL.SUCCESS_SHUTDOWN);
          expect(event.getSignalPayload()).toEqual({});
          expect(event.getArgs()).toBeInstanceOf(Arguments);
          expect(
            event
              .getArgs()
              .getParent()
              ?.getParent(),
          ).toBe(args);
          expect(event.getArgs().get('testArgument')).toEqual('test-argument-value');
          expect(event.getArgs().get('pre-configure-option')).toEqual('test1');
          expect(event.getArgs().get('post-configure-option')).toEqual('test2');
        });

        await module.handleRun(runEvent);

        expect(configureSpy).toHaveBeenCalledTimes(1);
        expect(executeSpy).toHaveBeenCalledTimes(1);
        expect(terminateSpy).toHaveBeenCalledTimes(1);

        expect(preConfigureHandler).toHaveBeenCalledTimes(1);
        expect(postConfigureHandler).toHaveBeenCalledTimes(1);
        expect(preExecuteHandler).toHaveBeenCalledTimes(1);
        expect(preTerminateHandler).toHaveBeenCalledTimes(1);
        expect(postTerminateHandler).toHaveBeenCalledTimes(1);

        // The event the lifecycle cannot emit, as this handler exits: with what RunEvent
        // carried, once the process is terminated and before the exit
        expect(postRunHandler).toHaveBeenCalledTimes(1);
        const postRunEvent: PostRunEvent = postRunHandler.mock.calls[0][0];
        expect(postRunEvent).toBeInstanceOf(PostRunEvent);
        expect(postRunEvent.getServiceContainer()).toBe(serviceContainer);
        expect(postRunEvent.getArguments()).toBe(args);
        expect(postRunEvent.getEnv()).toEqual('test');
        expect(postTerminateHandler.mock.invocationCallOrder[0]).toBeLessThan(
          postRunHandler.mock.invocationCallOrder[0],
        );
        expect(postRunHandler.mock.invocationCallOrder[0]).toBeLessThan(
          (process.exit as unknown as MockInstance).mock.invocationCallOrder[0],
        );

        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(0);

        expect(log.mock.calls.every(([, scope]) => scope === 'process-manager')).toBe(true);
        expect(logged()).toEqual([
          ['info', 'Process starting', { process: 'test-process' }],
          ['info', 'Process stopping', { process: 'test-process', reason: 'SUCCESS_SHUTDOWN' }],
          [
            'info',
            'Process stopped',
            { process: 'test-process', exitCode: 0, durationMs: expect.any(Number) },
          ],
        ]);
        // What the logger still holds is written before the process exits
        expect(flush).toHaveBeenCalledTimes(1);
        expect(flush.mock.invocationCallOrder[0]).toBeLessThan(
          (process.exit as unknown as MockInstance).mock.invocationCallOrder[0],
        );
      });

      it('should run the process corresponding to provided name in the arguments and exit with error if the "execute" method returns false', async () => {
        const args = Arguments.create({}, ['test-process', 'test-argument-value']);
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: args,
          env: 'test',
        });

        executeSpy.mockResolvedValueOnce(false);

        preTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.FAILURE_SHUTDOWN);
          expect(event.getSignalPayload()).toEqual({});
        });

        postTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.FAILURE_SHUTDOWN);
          expect(event.getSignalPayload()).toEqual({});
        });

        await module.handleRun(runEvent);

        expect(configureSpy).toHaveBeenCalledTimes(1);
        expect(executeSpy).toHaveBeenCalledTimes(1);
        expect(terminateSpy).toHaveBeenCalledTimes(1);

        expect(preConfigureHandler).toHaveBeenCalledTimes(1);
        expect(postConfigureHandler).toHaveBeenCalledTimes(1);
        expect(preExecuteHandler).toHaveBeenCalledTimes(1);
        expect(preTerminateHandler).toHaveBeenCalledTimes(1);
        expect(postTerminateHandler).toHaveBeenCalledTimes(1);

        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(1);
      });

      it("should not do anything if there's no process corresponding to the name in the arguments", async () => {
        const args = Arguments.create({}, ['unknown-process', 'test-argument-value']);
        const event = new RunEvent({
          serviceContainer,
          arguments: args,
          env: 'test',
        });

        await module.handleRun(event);

        expect(configureSpy).not.toHaveBeenCalled();
        expect(executeSpy).not.toHaveBeenCalled();
        expect(terminateSpy).not.toHaveBeenCalled();
        expect(terminateSpy).not.toHaveBeenCalled();

        expect(preConfigureHandler).not.toHaveBeenCalled();
        expect(postConfigureHandler).not.toHaveBeenCalled();
        expect(preExecuteHandler).not.toHaveBeenCalled();
        expect(preTerminateHandler).not.toHaveBeenCalled();
        expect(postTerminateHandler).not.toHaveBeenCalled();

        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(1);
      });

      it('should terminate the process in case of SIGINT', async () => {
        const args = Arguments.create({}, ['test-process', 'test-argument-value']);
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: args,
          env: 'test',
        });

        // A long-running process: it only ends when it is asked to
        executeSpy.mockImplementationOnce(() => new Promise(() => undefined));
        module.handleRun(runEvent);
        await vi.waitFor(() => expect(executeSpy).toHaveBeenCalled());

        expect(preConfigureHandler).toHaveBeenCalledTimes(1);
        expect(postConfigureHandler).toHaveBeenCalledTimes(1);
        expect(preExecuteHandler).toHaveBeenCalledTimes(1);

        vi.clearAllMocks();

        preTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.SIGINT);
          expect(event.getSignalPayload()).toEqual({});
        });

        postTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.SIGINT);
          expect(event.getSignalPayload()).toEqual({});
        });

        process.emit('SIGINT', 'SIGINT');
        await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());

        expect(preTerminateHandler).toHaveBeenCalledTimes(1);
        expect(postTerminateHandler).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(0);
      });

      it('should terminate the process in case of SIGTERM', async () => {
        const args = Arguments.create({}, ['test-process', 'test-argument-value']);
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: args,
          env: 'test',
        });

        // A long-running process: it only ends when it is asked to
        executeSpy.mockImplementationOnce(() => new Promise(() => undefined));
        module.handleRun(runEvent);
        await vi.waitFor(() => expect(executeSpy).toHaveBeenCalled());

        expect(preConfigureHandler).toHaveBeenCalledTimes(1);
        expect(postConfigureHandler).toHaveBeenCalledTimes(1);
        expect(preExecuteHandler).toHaveBeenCalledTimes(1);

        vi.clearAllMocks();

        preTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.SIGTERM);
          expect(event.getSignalPayload()).toEqual({});
        });

        postTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.SIGTERM);
          expect(event.getSignalPayload()).toEqual({});
        });

        process.emit('SIGTERM', 'SIGTERM');
        await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());

        expect(preTerminateHandler).toHaveBeenCalledTimes(1);
        expect(postTerminateHandler).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(0);
      });

      it('should terminate the process in case of uncaughtException', async () => {
        const args = Arguments.create({}, ['test-process', 'test-argument-value']);
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: args,
          env: 'test',
        });

        // A long-running process: it only ends when it is asked to
        executeSpy.mockImplementationOnce(() => new Promise(() => undefined));
        module.handleRun(runEvent);
        await vi.waitFor(() => expect(executeSpy).toHaveBeenCalled());

        expect(preConfigureHandler).toHaveBeenCalledTimes(1);
        expect(postConfigureHandler).toHaveBeenCalledTimes(1);
        expect(preExecuteHandler).toHaveBeenCalledTimes(1);

        vi.clearAllMocks();

        const error = new Error();

        preTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.UNCAUGHT_EXCEPTION);
          expect(event.getSignalPayload()).toEqual({ error });
        });

        postTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.UNCAUGHT_EXCEPTION);
          expect(event.getSignalPayload()).toEqual({ error });
        });

        process.emit('uncaughtException', error);
        await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());

        expect(preTerminateHandler).toHaveBeenCalledTimes(1);
        expect(postTerminateHandler).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(1);
        // Told with the error, should no other module display it
        expect(logged()).toEqual([
          [
            'error',
            'Process stopping',
            { process: 'test-process', reason: 'UNCAUGHT_EXCEPTION', error },
          ],
          ['info', 'Process stopped', expect.objectContaining({ exitCode: 1 })],
        ]);
      });

      it('should terminate the process in case of unhandledRejection', async () => {
        const args = Arguments.create({}, ['test-process', 'test-argument-value']);
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: args,
          env: 'test',
        });

        process.removeAllListeners('unhandledRejection');
        // A long-running process: it only ends when it is asked to
        executeSpy.mockImplementationOnce(() => new Promise(() => undefined));
        module.handleRun(runEvent);
        await vi.waitFor(() => expect(executeSpy).toHaveBeenCalled());

        expect(preConfigureHandler).toHaveBeenCalledTimes(1);
        expect(postConfigureHandler).toHaveBeenCalledTimes(1);
        expect(preExecuteHandler).toHaveBeenCalledTimes(1);

        vi.clearAllMocks();

        const error = new Error();
        const promise = Promise.reject(error).catch(() => undefined);

        preTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.UNHANDLED_REJECTION);
          expect(event.getSignalPayload()).toEqual({ reason: error, promise });
        });

        postTerminateHandler.mockImplementationOnce((event: PreTerminateEvent) => {
          expect(event.getSignal()).toEqual(SIGNAL.UNHANDLED_REJECTION);
          expect(event.getSignalPayload()).toEqual({ reason: error, promise });
        });

        process.emit('unhandledRejection', error, promise);
        await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());

        expect(preTerminateHandler).toHaveBeenCalledTimes(1);
        expect(postTerminateHandler).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(1);
        expect(logged()[0]).toEqual([
          'error',
          'Process stopping',
          { process: 'test-process', reason: 'UNHANDLED_REJECTION', error },
        ]);
      });
      it('should terminate the process only once when several signals are received', async () => {
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: Arguments.create({}, ['test-process', 'test-argument-value']),
          env: 'test',
        });
        executeSpy.mockImplementationOnce(() => new Promise(() => undefined));
        // A termination that takes time
        terminateSpy.mockImplementationOnce(() => new Promise((resolve) => setTimeout(resolve, 10)));
        module.handleRun(runEvent);
        await vi.waitFor(() => expect(executeSpy).toHaveBeenCalled());

        process.emit('SIGTERM', 'SIGTERM');
        process.emit('SIGTERM', 'SIGTERM');
        process.emit('uncaughtException', new Error());
        await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());

        expect(terminateSpy).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(0);

        const ignored = 'Signal ignored, the process is already stopping';
        expect(logged()).toEqual([
          ['info', 'Process starting', { process: 'test-process' }],
          ['info', 'Process stopping', { process: 'test-process', reason: 'SIGTERM' }],
          ['debug', ignored, { process: 'test-process', reason: 'SIGTERM' }],
          ['debug', ignored, { process: 'test-process', reason: 'UNCAUGHT_EXCEPTION' }],
          ['info', 'Process stopped', expect.objectContaining({ exitCode: 0 })],
        ]);
      });

      it('should exit with an error when the termination fails', async () => {
        const error = new Error('termination error');
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const runEvent = new RunEvent({
          serviceContainer,
          arguments: Arguments.create({}, ['test-process', 'test-argument-value']),
          env: 'test',
        });
        executeSpy.mockImplementationOnce(() => new Promise(() => undefined));
        terminateSpy.mockRejectedValueOnce(error);
        module.handleRun(runEvent);
        await vi.waitFor(() => expect(executeSpy).toHaveBeenCalled());

        process.emit('SIGTERM', 'SIGTERM');
        await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());

        expect(consoleErrorSpy).not.toHaveBeenCalled();
        expect(logged().slice(2)).toEqual([
          ['error', 'Process termination failed', { process: 'test-process', error }],
          ['info', 'Process stopped', expect.objectContaining({ exitCode: 1 })],
        ]);
        // As after a listener of RunEvent that throws: the run did not get to its end
        expect(postRunHandler).not.toHaveBeenCalled();
        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(1);
        consoleErrorSpy.mockRestore();
      });

      it('should exit with an error when a listener of PostRunEvent fails', async () => {
        const error = new Error('post run error');
        postRunHandler.mockRejectedValueOnce(error);

        await module.handleRun(
          new RunEvent({
            serviceContainer,
            arguments: Arguments.create({}, ['test-process', 'test-argument-value']),
            env: 'test',
          }),
        );

        expect(logged().slice(2)).toEqual([
          ['error', 'Process termination failed', { process: 'test-process', error }],
          ['info', 'Process stopped', expect.objectContaining({ exitCode: 1 })],
        ]);
        expect(process.exit).toHaveBeenCalledTimes(1);
        expect(process.exit).toHaveBeenCalledWith(1);
      });

      it('should print the error of a termination that fails when the logger would drop it', async () => {
        const error = new Error('termination error');
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        loggers.setLevel('silent');
        executeSpy.mockImplementationOnce(() => new Promise(() => undefined));
        terminateSpy.mockRejectedValueOnce(error);
        module.handleRun(
          new RunEvent({
            serviceContainer,
            arguments: Arguments.create({}, ['test-process', 'test-argument-value']),
            env: 'test',
          }),
        );
        await vi.waitFor(() => expect(executeSpy).toHaveBeenCalled());

        process.emit('SIGTERM', 'SIGTERM');
        await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());

        expect(consoleErrorSpy).toHaveBeenCalledWith(error);
        expect(logged().map(([, message]) => message)).not.toContain('Process termination failed');
        expect(process.exit).toHaveBeenCalledWith(1);
        consoleErrorSpy.mockRestore();
        loggers.setLevel('trace');
      });
    });
  });
}); 