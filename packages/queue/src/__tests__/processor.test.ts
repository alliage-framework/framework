import { describe, it, expect } from 'vitest';

import { AbstractJobProcessor } from '../processor';

describe('queue/processor', () => {
  describe('AbstractJobProcessor', () => {
    class Processor extends AbstractJobProcessor {}

    describe('#addHandler / #getHandlers', () => {
      it('should have no handler at first', () => {
        expect(new Processor().getHandlers()).toEqual([]);
      });

      it('should keep its handlers, in the order they were added in', () => {
        const processor = new Processor();
        const first = { queue: 'emails', name: 'welcome', schema: undefined, handle: () => {} };
        const second = { queue: 'emails', name: undefined, schema: undefined, handle: () => {} };
        processor.addHandler(first);
        processor.addHandler(second);

        expect(processor.getHandlers()).toEqual([first, second]);
        expect(new Processor().getHandlers()).toEqual([]);
      });
    });
  });
});
