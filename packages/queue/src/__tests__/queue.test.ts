import { ServiceContainer } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';

import { AbstractQueueAdapter } from '../adapter';
import { defineJob } from '../definition';
import { queue } from '../dependencies';
import {
  InvalidJobDataError,
  JobQueueMismatchError,
  UnknownQueueAdapterError,
  UnknownQueueError,
} from '../errors';
import { QueuePostSendEvent, QueuePreSendEvent } from '../events';
import { Queue, QueueManager } from '../queue';

describe('queue/queue', () => {
  class FakeAdapter extends AbstractQueueAdapter {
    constructor(private name: string) {
      super();
    }

    getName = () => this.name;

    send = vi.fn(async (..._args: unknown[]) => 'job-1');

    consume = vi.fn();

    close = vi.fn(async () => {});
  }

  const emails = { concurrency: 2, retry: { attempts: 3, delay: 1000, multiplier: 2 } };
  const reports = { concurrency: 1, retry: { attempts: 1, delay: 0, multiplier: 1 } };
  const log = { debug: vi.fn() };
  let eventManager: EventManager;
  let adapters: FakeAdapter[];
  // The events emitted, in order
  let events: any[];

  const createManager = (adapter = 'fake') =>
    new QueueManager(
      { adapter, queues: { emails, reports } },
      adapters,
      eventManager,
      log as any,
    );

  beforeEach(() => {
    log.debug.mockClear();
    eventManager = new EventManager();
    adapters = [new FakeAdapter('other'), new FakeAdapter('fake')];
    events = [];
    [QueuePreSendEvent, QueuePostSendEvent].forEach((event) =>
      eventManager.on(event, (e: unknown) => void events.push(e)),
    );
  });

  describe('QueueManager', () => {
    describe('#getAdapter', () => {
      it('should give the adapter the configuration names, looked for once', () => {
        const manager = createManager();

        expect(log.debug).not.toHaveBeenCalled();
        expect(manager.getAdapter()).toBe(adapters[1]);
        expect(manager.getAdapter()).toBe(adapters[1]);
        expect(log.debug).toHaveBeenCalledTimes(1);
        expect(log.debug).toHaveBeenCalledWith('Queue adapter selected', { adapter: 'fake' });
      });

      it('should fail when no adapter has the name of the configuration', () => {
        const manager = createManager('redis');

        expect(() => manager.getAdapter()).toThrow(UnknownQueueAdapterError);
        expect(() => manager.getAdapter()).toThrow(
          'Unknown queue adapter "redis". Available adapters: other, fake.',
        );
      });
    });

    describe('#getQueueNames / #getQueueConfig', () => {
      it('should give the queues of the configuration and their settings', () => {
        const manager = createManager();

        expect(manager.getQueueNames()).toEqual(['emails', 'reports']);
        expect(manager.getQueueConfig('emails')).toBe(emails);
        expect(manager.getQueueConfig('reports')).toBe(reports);
      });

      it.each(['emials', 'toString'])('should fail for "%s", which is not one of them', (name) => {
        expect(() => createManager().getQueueConfig(name)).toThrow(UnknownQueueError);
        expect(() => createManager().getQueueConfig(name)).toThrow(
          `Unknown queue "${name}". Queues of "config/queue.yaml": emails, reports.`,
        );
      });
    });

    describe('#get', () => {
      it('should give one queue for each name of the configuration, without looking for the adapter', () => {
        const manager = createManager('redis');
        const queueOfEmails = manager.get('emails');

        expect(queueOfEmails).toBeInstanceOf(Queue);
        expect(queueOfEmails.getName()).toEqual('emails');
        expect(manager.get('emails')).toBe(queueOfEmails);
        expect(manager.get('reports')).not.toBe(queueOfEmails);
      });

      it('should fail for a queue the configuration does not declare', () => {
        expect(() => createManager().get('emials')).toThrow(UnknownQueueError);
      });
    });

    describe('#close', () => {
      it('should close the adapter once, however many times it is called', async () => {
        const manager = createManager();
        manager.getAdapter();

        await Promise.all([manager.close(), manager.close()]);
        await manager.close();

        expect(adapters[1].close).toHaveBeenCalledTimes(1);
        expect(adapters[0].close).not.toHaveBeenCalled();
        expect(log.debug).toHaveBeenCalledWith('Queue adapter closed', { adapter: 'fake' });
      });

      it('should do nothing when nothing needed the adapter', async () => {
        await createManager('redis').close();

        adapters.forEach((adapter) => expect(adapter.close).not.toHaveBeenCalled());
      });
    });
  });

  describe('Queue', () => {
    describe('#send', () => {
      it('should send the job through the adapter between PRE_SEND and POST_SEND, and return its id', async () => {
        const id = await createManager().get('emails').send('welcome', { to: 'jane' });

        expect(id).toEqual('job-1');
        expect(adapters[1].send).toHaveBeenCalledWith(
          'emails',
          { name: 'welcome', data: { to: 'jane' } },
          { delay: 0, native: undefined },
        );
        expect(events.map((event) => event.getType().split('/').pop())).toEqual([
          'PRE_SEND',
          'POST_SEND',
        ]);
        const [preSendEvent, postSendEvent] = events;
        expect(preSendEvent.getQueue()).toEqual('emails');
        expect(preSendEvent.getName()).toEqual('welcome');
        expect(preSendEvent.getData()).toEqual({ to: 'jane' });
        expect(preSendEvent.getDelay()).toBe(0);
        expect(preSendEvent.getNative()).toBeUndefined();
        expect(postSendEvent.getQueue()).toEqual('emails');
        expect(postSendEvent.getId()).toEqual('job-1');
        expect(postSendEvent.getName()).toEqual('welcome');
        expect(postSendEvent.getData()).toEqual({ to: 'jane' });
        expect(postSendEvent.getDelay()).toBe(0);
      });

      it('should give the delay and the options of the broker to the adapter', async () => {
        await createManager()
          .get('emails')
          .send('welcome', 'jane', { delay: 5000, native: { priority: 1 } });

        expect(adapters[1].send).toHaveBeenCalledWith(
          'emails',
          { name: 'welcome', data: 'jane' },
          { delay: 5000, native: { priority: 1 } },
        );
      });

      it('should send a job without data with null', async () => {
        await createManager().get('emails').send('cleanup');

        expect(adapters[1].send).toHaveBeenCalledWith(
          'emails',
          { name: 'cleanup', data: null },
          expect.any(Object),
        );
      });

      it('should send what a listener of PRE_SEND set: the data, the delay and the options of the broker', async () => {
        eventManager.on(QueuePreSendEvent, (event) => {
          event
            .setData({ ...(event.getData() as object), traceId: 'abc' })
            .setDelay(100)
            .setNative({ priority: 2 });
        });
        await createManager().get('emails').send('welcome', { to: 'jane' });

        expect(adapters[1].send).toHaveBeenCalledWith(
          'emails',
          { name: 'welcome', data: { to: 'jane', traceId: 'abc' } },
          { delay: 100, native: { priority: 2 } },
        );
        expect(events[1].getData()).toEqual({ to: 'jane', traceId: 'abc' });
        expect(events[1].getDelay()).toBe(100);
      });

      describe('a job of a definition', () => {
        const welcome = defineJob({
          queue: 'emails',
          name: 'welcome',
          data: z.object({ to: z.string(), at: z.coerce.date().optional() }),
        });

        it('should be sent under the name of its definition, with its data as it was given', async () => {
          const at = new Date(0);
          const id = await createManager().get('emails').send(welcome, { to: 'jane', at }, { delay: 10 });

          expect(id).toEqual('job-1');
          // Not what the schema makes of it: the processor is the one that parses it
          expect(adapters[1].send).toHaveBeenCalledWith(
            'emails',
            { name: 'welcome', data: { to: 'jane', at } },
            { delay: 10, native: undefined },
          );
          expect(events[0].getName()).toEqual('welcome');
        });

        it('should not be sent when its data does not match its schema', async () => {
          const send = createManager().get('emails').send(welcome, { to: 42 } as never);

          await expect(send).rejects.toThrow(InvalidJobDataError);
          await expect(send).rejects.toThrow(
            'Invalid data for the "welcome" job of the queue "emails": to: Invalid input: expected string, received number',
          );
          expect(adapters[1].send).not.toHaveBeenCalled();
        });

        it('should not be sent when its schema cannot read what JSON makes of its data', async () => {
          // A date leaves as a string: a schema that only takes a Date would refuse it in the worker
          const strict = defineJob({ queue: 'emails', name: 'strict', data: z.object({ at: z.date() }) });

          await expect(
            createManager().get('emails').send(strict, { at: new Date(0) }),
          ).rejects.toThrow('at: Invalid input: expected date, received string');
          expect(adapters[1].send).not.toHaveBeenCalled();
        });

        it('should be checked as a listener of PRE_SEND left its data', async () => {
          eventManager.on(QueuePreSendEvent, (event) => void event.setData({ to: null }));

          await expect(createManager().get('emails').send(welcome, { to: 'jane' })).rejects.toThrow(
            InvalidJobDataError,
          );
        });

        it('should not be sent to another queue than the one of its definition', async () => {
          const send = createManager().get('reports').send(welcome as never, { to: 'jane' } as never);

          await expect(send).rejects.toThrow(JobQueueMismatchError);
          await expect(send).rejects.toThrow(
            'The "welcome" jobs go through the queue "emails": they cannot be sent to the queue "reports"',
          );
          expect(events).toEqual([]);
        });
      });

      it.each([-1, NaN, Infinity])('should refuse a delay of %d', async (delay) => {
        await expect(createManager().get('emails').send('welcome', null, { delay })).rejects.toThrow(
          new RangeError('The delay of a job must be a positive number of milliseconds'),
        );
        expect(adapters[1].send).not.toHaveBeenCalled();
      });
    });
  });

  describe('queue', () => {
    it('should be the dependency of a service on a queue of the configuration', () => {
      const serviceContainer = new ServiceContainer();
      const manager = createManager();
      serviceContainer.addService('queue_manager', manager);

      expect(serviceContainer.getDependency(queue('emails'))).toBe(manager.get('emails'));
      expect(() => serviceContainer.getDependency(queue('emials'))).toThrow(UnknownQueueError);
    });
  });
});
