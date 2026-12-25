import { describe, it, expect } from 'vitest';

import { AbstractInstallationProcedure } from '..';
import { MODULE_TYPE } from '../../schemas/manifest';

describe('module-installer/installation-procedure', () => {
  describe('AbstractInstallationProcedure', () => {
    class InstallationProcedure extends AbstractInstallationProcedure {
      getName() {
        return 'test';
      }

      proceed() {}
    }

    const procedure = new InstallationProcedure();
    describe('#getSchema', () => {
      it('should return a schema accepting anything when not overriden', () => {
        expect(procedure.getParamsSchema().safeParse({ any: 'thing' }).success).toBe(true);
      });
    });

    describe('#revert', () => {
      it('should do nothing when not overriden', () => {
        const manifest = { type: MODULE_TYPE.MODULE, dependencies: [], installationProcedures: {} };

        expect(
          procedure.revert(manifest, '/path/to/module', { confirm: async () => true }),
        ).toBeUndefined();
      });
    });
  });
}); 