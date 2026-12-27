import { describe, it, expect } from 'vitest';

import { AbstractGuard } from '../guard';

describe('guard/guard', () => {
  describe('AbstractGuard', () => {
    class Guard extends AbstractGuard {
      canActivate = () => true;
    }

    describe('#isGlobal', () => {
      it('should not be global by default', () => {
        expect(new Guard().isGlobal()).toBe(false);
      });
    });
  });
});
