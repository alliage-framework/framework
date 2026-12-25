import { z } from 'zod';

import { AbstractInstallationProcedure } from '../abstract-installation-procedure.js';
import { Manifest } from '../../schemas/manifest.js';

export const MESSAGE_PROCEDURE_NAME = '@module-installer/INSTALLATION_PROCEDURE/MESSAGE';

const schema = z.string();

/** Prints what the user has to know or to do once the module is installed */
export class MessageInstallationProcedure extends AbstractInstallationProcedure<typeof schema> {
  getName() {
    return 'message';
  }

  getParamsSchema() {
    return schema;
  }

  proceed(manifest: Manifest<{ message?: string }>) {
    const { message } = manifest.installationProcedures;
    if (message) {
      process.stdout.write(`${message}\n`);
    }
  }
}
