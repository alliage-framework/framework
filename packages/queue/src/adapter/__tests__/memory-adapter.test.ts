import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { AbstractQueueAdapter, Delivery, MEMORY_ADAPTER_NAME, MemoryQueueAdapter } from '..';

// What the contract of an adapter asks for is checked by the conformance cases
// (../../__tests__/conformance.test.ts): here is what is the memory adapter's own
describe('queue/adapter/memory-adapter', () => {
  describe('MemoryQueueAdapter', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const options = { delay: 0, native: undefined };

    it('should be a queue adapter named "memory"', () => {
      const adapter = new MemoryQueueAdapter();

      expect(adapter).toBeInstanceOf(AbstractQueueAdapter);
      expect(adapter.getName()).toEqual('memory');
      expect(MEMORY_ADAPTER_NAME).toEqual('memory');
    });

    it('should give each job the next number as its id', () => {
      const adapter = new MemoryQueueAdapter();

      expect(adapter.send('emails', { name: 'a', data: null }, options)).toEqual('1');
      expect(adapter.send('reports', { name: 'b', data: null }, options)).toEqual('2');
    });

    it('should serialize a job when it is sent: what is done to its data afterwards is not sent', async () => {
      const adapter = new MemoryQueueAdapter();
      const deliveries: Delivery[] = [];
      adapter.consume('emails', { concurrency: 1 }, async (delivery) => void deliveries.push(delivery));
      const data = { to: 'jane' };
      adapter.send('emails', { name: 'welcome', data }, options);
      data.to = 'changed';
      await vi.runAllTimersAsync();

      expect(deliveries[0].job.data).toEqual({ to: 'jane' });
      expect(deliveries[0].native).toEqual({
        id: '1',
        payload: '{"name":"welcome","data":{"to":"jane"}}',
        attempt: 1,
      });
    });

    it('should refuse at once a job that cannot be serialized', () => {
      const adapter = new MemoryQueueAdapter();
      const data: Record<string, unknown> = {};
      data.self = data;

      expect(() => adapter.send('emails', { name: 'welcome', data }, options)).toThrow(TypeError);
    });

    it('should keep the jobs that were rejected, with their queue and the error', async () => {
      const adapter = new MemoryQueueAdapter();
      const error = new Error('for good');
      adapter.consume('emails', { concurrency: 1 }, async (delivery) => {
        await (delivery.job.attempt === 1 ? delivery.retry(10) : delivery.reject(error));
      });
      adapter.send('emails', { name: 'welcome', data: 1 }, options);

      expect(adapter.getRejectedJobs()).toEqual([]);
      await vi.runAllTimersAsync();

      expect(adapter.getRejectedJobs()).toEqual([
        { id: '1', payload: '{"name":"welcome","data":1}', attempt: 2, queue: 'emails', error },
      ]);
    });

    it('should forget the jobs that wait for their delay when it is closed', async () => {
      const adapter = new MemoryQueueAdapter();
      const handle = vi.fn(async () => {});
      adapter.consume('emails', { concurrency: 1 }, handle);
      adapter.send('emails', { name: 'later', data: null }, { ...options, delay: 1000 });

      await adapter.close();
      await vi.runAllTimersAsync();

      expect(handle).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
