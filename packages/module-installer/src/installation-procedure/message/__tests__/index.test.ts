import { describe, it, expect, afterEach, vi } from 'vitest';

import { MessageInstallationProcedure } from '..';
import { MODULE_TYPE } from '../../../schemas/manifest';
import { capture } from '../../../__tests__/helpers';

describe('module-installer/installation-procedures/message', () => {
  describe('MessageInstallationProcedure', () => {
    const procedure = new MessageInstallationProcedure();
    const manifest = (message?: string) => ({
      type: MODULE_TYPE.MODULE,
      dependencies: [],
      installationProcedures: { message },
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should be named after its key in the manifest, which is a string', () => {
      expect(procedure.getName()).toEqual('message');
      expect(procedure.getParamsSchema().safeParse('Do this').success).toBe(true);
      expect(procedure.getParamsSchema().safeParse(['Do this']).success).toBe(false);
    });

    it('should print the message of the manifest, if any', () => {
      const stdout = capture('stdout');

      procedure.proceed(manifest());
      procedure.proceed(manifest('Add "--use-typescript" to your scripts'));

      expect(stdout.output).toEqual('Add "--use-typescript" to your scripts\n');
    });
  });
});
