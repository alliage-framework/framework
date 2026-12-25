import { setTimeout as wait } from 'node:timers/promises';
import { describe, it, expect } from 'vitest';

import { BranchState, fork } from '../branch';

describe('dependency-injection/branch', () => {
  describe('BranchState', () => {
    it('should hold one value for the whole process outside any branch', () => {
      const state = new BranchState('initial');

      expect(state.get()).toEqual('initial');

      state.set('changed');

      expect(state.get()).toEqual('changed');
    });
  });

  describe('#fork', () => {
    it('should return what the callback returns', async () => {
      expect(fork(() => 'result')).toEqual('result');
      await expect(fork(async () => 'async result')).resolves.toEqual('async result');
    });

    it('should start a branch with the values of the branch it is forked from', () => {
      const state = new BranchState('root');

      fork(() => {
        expect(state.get()).toEqual('root');

        state.set('parent');
        fork(() => {
          expect(state.get()).toEqual('parent');
        });
      });
    });

    it('should keep what is set in a branch out of the branch it is forked from', () => {
      const state = new BranchState('root');

      fork(() => {
        state.set('parent');
        fork(() => {
          state.set('child');

          expect(state.get()).toEqual('child');
        });

        expect(state.get()).toEqual('parent');
      });

      expect(state.get()).toEqual('root');
    });

    it('should keep a falsy value set in a branch', () => {
      const state = new BranchState<string | undefined>('root');

      fork(() => {
        state.set(undefined);

        expect(state.get()).toBeUndefined();
      });
    });

    it('should keep the states apart from each other', () => {
      const first = new BranchState('first');
      const second = new BranchState('second');

      fork(() => {
        first.set('changed');

        expect(first.get()).toEqual('changed');
        expect(second.get()).toEqual('second');
      });
    });

    it('should follow each branch through what it awaits, whatever runs beside it', async () => {
      const state = new BranchState('root');
      const run = (name: string, delay: number) =>
        fork(async () => {
          state.set(name);
          await wait(delay);
          return state.get();
        });

      await expect(Promise.all([run('slow', 20), run('fast', 1)])).resolves.toEqual([
        'slow',
        'fast',
      ]);
      expect(state.get()).toEqual('root');
    });
  });
});
