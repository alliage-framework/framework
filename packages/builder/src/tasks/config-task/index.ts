import { z } from 'zod';

import { ConfigCompiler } from '@alliage/config-loader';

import { AbstractTask } from '../abstract-task/index.js';

export const CONFIG_TASK_NAME = '@builder/tasks/CONFIG_TASK';

const paramsSchema = z.strictObject({});

/**
 * Compiles the configuration files to JavaScript, which the config loader reads instead of the
 * YAML files outside of the development environment
 */
export class ConfigTask extends AbstractTask<typeof paramsSchema> {
  private compiler: ConfigCompiler;

  constructor(compiler: ConfigCompiler) {
    super();
    this.compiler = compiler;
  }

  getName() {
    return 'config';
  }

  getParamsSchema() {
    return paramsSchema;
  }

  async run(): Promise<void> {
    await this.compiler.compile();
  }
}
