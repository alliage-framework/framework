import { describe, it, expect } from 'vitest';

import { AbstractInstallationProcedure } from '..';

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
  });
}); 