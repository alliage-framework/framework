import { AbstractTask, ShellTask } from '@alliage/builder';
import { EventManager } from '@alliage/lifecycle';

import { getBinaryPath } from '../../helpers.js';
import { BeforeRunEvent, AfterRunEvent } from './events.js';
import { z } from 'zod';

const schema = z.looseObject({
  projectPath: z.string(),
});

export type Params = z.infer<typeof schema>;
export class TypeScriptTask extends AbstractTask {
  private eventManager: EventManager;

  constructor(eventManager: EventManager) {
    super();
    this.eventManager = eventManager;
  }

  getName() {
    return 'typescript';
  }

  getParamsSchema() {
    return schema;
  }

  async run({ projectPath }: Params) {
    const tscPath = await getBinaryPath('tsc');
    const beforeRunEvent = await this.eventManager.emit(
      new BeforeRunEvent({
        tscPath,
        projectPath,
        shellTask: new ShellTask(this.eventManager),
        command: `${tscPath} -p ${projectPath}`,
      }),
    );
    const shellTask = beforeRunEvent.getShellTask();
    const cmd = beforeRunEvent.getCommand();

    await shellTask.run({ cmd });

    await this.eventManager.emit(
      new AfterRunEvent({ tscPath, projectPath, shellTask, command: cmd }),
    );
  }
}

export * from './events.js';
