import { exec, ExecException } from 'child_process';
import { z } from 'zod';

import { EventManager } from '@alliage/lifecycle';

import { AbstractTask } from '../abstract-task/index.js';
import { ShellTaskBeforeRunEvent, ShellTaskErrorEvent, ShellTaskSuccessEvent } from './events.js';

export const TASK_NAME = '@builder/tasks/SHELL_TASK';

export class CommandError extends Error {
  public stdout: string;

  public stderr: string;

  public error: ExecException;

  constructor(error: ExecException, stdout: string, stderr: string) {
    super(error.message);
    this.error = error;
    this.stderr = stderr;
    this.stdout = stdout;
  }
}

const paramsSchema = z.strictObject({
  cmd: z.string(),
});
export class ShellTask extends AbstractTask<typeof paramsSchema> {
  private eventManager: EventManager;

  constructor(eventManager: EventManager) {
    super();
    this.eventManager = eventManager;
  }

  getName() {
    return 'shell';
  }

  getParamsSchema() {
    return paramsSchema;
  }

  async run(params: z.infer<typeof paramsSchema>): Promise<void> {
    const beforeRunEvent = await this.eventManager.emit(
      new ShellTaskBeforeRunEvent({ command: params.cmd }),
    );
    const cmd = beforeRunEvent.getCommand();

    return new Promise((resolve, reject) => {
      exec(cmd, async (error: ExecException | null, stdout: string, stderr: string) => {
        if (error) {
          const exception = new CommandError(error, stdout, stderr);
          await this.eventManager.emit(
            new ShellTaskErrorEvent({ command: cmd, error: exception }),
          );
          reject(exception);
        } else {
          await this.eventManager.emit(
            new ShellTaskSuccessEvent({ command: cmd, successOutput: stdout, errorOutput: stderr }),
          );
          resolve();
        }
      });
    });
  }
}

export * from './events.js';
