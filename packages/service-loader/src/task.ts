import { z } from 'zod';

import { AbstractTask } from '@alliage/builder';

import { ServiceCompiler } from './compiler.js';

const paramsSchema = z.strictObject({
  basePath: z.string(),
});

/**
 * The build task that compiles the list of the files holding the services of a directory.
 * This file is the only one that imports the builder: the module imports it during a build.
 */
export class ServicesTask extends AbstractTask<typeof paramsSchema> {
  private compiler: ServiceCompiler;

  constructor(compiler: ServiceCompiler) {
    super();
    this.compiler = compiler;
  }

  getName() {
    return 'services';
  }

  getParamsSchema() {
    return paramsSchema;
  }

  async run(params: z.infer<typeof paramsSchema>): Promise<void> {
    await this.compiler.compile(params.basePath);
  }
}
