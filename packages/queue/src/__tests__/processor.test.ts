import { describe, it, expect } from 'vitest';

import { AbstractJobProcessor } from '../processor';

describe('queue/processor', () => {
  describe('AbstractJobProcessor', () => {
    class Processor extends AbstractJobProcessor {
      getQueueName = () => 'emails';

      process = () => {};
    }

    describe('#getJobNames', () => {
      it('should take every job of its queue by default', () => {
        expect(new Processor().getJobNames()).toBeUndefined();
      });
    });
  });
});
