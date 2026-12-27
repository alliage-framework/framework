import { CommandBuilder } from '@alliage/framework';
import { AbstractProcess } from '@alliage/process-manager';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { WORK_PROCESS_NAME, WorkProcess } from '../work-process';

describe('queue/process/work-process', () => {
  describe('WorkProcess', () => {
    const worker = { start: vi.fn(async (_queues: string[]) => {}) };
    const args = (queues: string) => ({ get: () => queues }) as any;

    beforeEach(() => {
      vi.useFakeTimers();
      worker.start.mockClear();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should be the "queue:work" process', () => {
      const process = new WorkProcess(worker as any);

      expect(process).toBeInstanceOf(AbstractProcess);
      expect(process.getName()).toEqual('queue:work');
      expect(WORK_PROCESS_NAME).toEqual('queue:work');
    });

    describe('#configure', () => {
      it('should take the queues to work on as an optional argument', () => {
        const builder = CommandBuilder.create();
        const addArgument = vi.spyOn(builder, 'addArgument');
        new WorkProcess(worker as any).configure(builder);

        expect(addArgument).toHaveBeenCalledWith('queues', {
          describe: expect.any(String),
          type: 'string',
          default: '',
        });
      });
    });

    describe('#execute / #terminate', () => {
      it('should start the worker on every queue by default, and run until it is shut down', async () => {
        const process = new WorkProcess(worker as any);
        const result = process.execute(args(''));
        await vi.advanceTimersByTimeAsync(0);

        expect(worker.start).toHaveBeenCalledWith([]);
        // What keeps Node.js running, whatever the adapter holds
        expect(vi.getTimerCount()).toBe(1);

        await process.terminate();
        expect(vi.getTimerCount()).toBe(0);

        process.shutdown(true);
        expect(await result).toBe(true);
      });

      it('should start the worker on the queues it is given', async () => {
        const process = new WorkProcess(worker as any);
        void process.execute(args('emails, reports,,'));
        await vi.advanceTimersByTimeAsync(0);

        expect(worker.start).toHaveBeenCalledWith(['emails', 'reports']);
        await process.terminate();
      });

      it('should fail when the worker cannot start', async () => {
        const error = new Error('unknown queue');
        worker.start.mockRejectedValueOnce(error);
        const process = new WorkProcess(worker as any);

        await expect(process.execute(args(''))).rejects.toBe(error);
        expect(vi.getTimerCount()).toBe(0);
        // Nothing to clear: it does not fail either
        await process.terminate();
      });
    });
  });
});
