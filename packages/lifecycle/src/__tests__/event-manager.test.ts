import { EventManager } from '../event-manager';
import { defineEvent, on } from '../events';
import { describe, it, expect, vi } from 'vitest';

const createDummyListener = (name: string, delay: number) => async (list: string[]): Promise<void> => {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, delay);
  });
  list.push(name);
};

describe('lifecycle/event-manager', () => {
  describe('EventManager', () => {
    describe('#on / #emit', () => {
      const eventManager = new EventManager();

      const listener1 = createDummyListener('listener1', 50);
      const listener2 = createDummyListener('listener2', 40);
      const listener3 = createDummyListener('listener3', 30);
      const listener4 = createDummyListener('listener4', 20);
      const listener5 = createDummyListener('listener5', 10);

      eventManager.on('event1', listener1);
      const unsub3 = eventManager.on('event1', listener3);
      eventManager.on('event1', listener5);

      eventManager.on('event2', listener2);
      eventManager.on('event2', listener4);

      it('should call the function attached to the event in the right order', async () => {
        const list1: string[] = [];
        await eventManager.emit('event1', list1);

        expect(list1).toEqual(['listener1', 'listener3', 'listener5']);

        const list2: string[] = [];
        await eventManager.emit('event2', list2);

        expect(list2).toEqual(['listener2', 'listener4']);
      });

      it('should allow to unsubscribe an event', async () => {
        unsub3();

        const list1: string[] = [];
        await eventManager.emit('event1', list1);

        expect(list1).toEqual(['listener1', 'listener5']);
      });
    });

    describe('unsubscribing', () => {
      const createListeners = (eventManager: EventManager, names: string[], calls: string[]) =>
        names.map((name) => eventManager.on('event', () => void calls.push(name)));

      it('should remove each listener, whatever was unsubscribed before', async () => {
        const eventManager = new EventManager();
        const calls: string[] = [];
        const [unsubscribeA, unsubscribeB] = createListeners(eventManager, ['A', 'B', 'C'], calls);

        unsubscribeA();
        unsubscribeB();
        await eventManager.emit('event');

        expect(calls).toEqual(['C']);
      });

      it('should not remove anything else when called twice', async () => {
        const eventManager = new EventManager();
        const calls: string[] = [];
        const [unsubscribeA] = createListeners(eventManager, ['A', 'B'], calls);

        unsubscribeA();
        unsubscribeA();
        await eventManager.emit('event');

        expect(calls).toEqual(['B']);
      });

      it('should only remove its own subscription of a listener subscribed twice', async () => {
        const eventManager = new EventManager();
        const calls: string[] = [];
        const listener = () => void calls.push('twice');

        eventManager.on('event', listener);
        eventManager.on('event', () => void calls.push('between'));
        const unsubscribeSecond = eventManager.on('event', listener);

        unsubscribeSecond();
        unsubscribeSecond();
        await eventManager.emit('event');

        expect(calls).toEqual(['twice', 'between']);
      });

      it('should still call the other listeners when one unsubscribes itself while called', async () => {
        const eventManager = new EventManager();
        const calls: string[] = [];
        const unsubscribeOnce = eventManager.on('event', () => {
          calls.push('once');
          unsubscribeOnce();
        });
        createListeners(eventManager, ['A', 'B'], calls);

        await eventManager.emit('event');
        await eventManager.emit('event');

        expect(calls).toEqual(['once', 'A', 'B', 'A', 'B']);
      });
    });

    describe('#on / #emit with events', () => {
      class FirstEvent extends defineEvent<{ calls: string[] }>()('@dummy/EVENTS/FIRST') {}
      class SecondEvent extends defineEvent<{ calls: string[] }>()('@dummy/EVENTS/SECOND') {}

      it('should call the listeners of the class of the event, in the right order', async () => {
        const eventManager = new EventManager();
        eventManager.on(FirstEvent, async (event) => {
          await new Promise((resolve) => {
            setTimeout(resolve, 10);
          });
          event.getCalls().push('listener1');
        });
        eventManager.on(SecondEvent, (event) => {
          event.getCalls().push('other');
        });
        eventManager.on(FirstEvent, (event) => {
          event.getCalls().push('listener2');
        });

        const event = new FirstEvent({ calls: [] });
        await eventManager.emit(event);

        expect(event.getCalls()).toEqual(['listener1', 'listener2']);
      });

      it('should return the event once the listeners have been called', async () => {
        const eventManager = new EventManager();
        const event = new FirstEvent({ calls: [] });

        expect(await eventManager.emit(event)).toBe(event);
      });

      it('should subscribe a binding', async () => {
        const eventManager = new EventManager();
        eventManager.on(on(FirstEvent, (event) => void event.getCalls().push('bound')));

        expect((await eventManager.emit(new FirstEvent({ calls: [] }))).getCalls()).toEqual([
          'bound',
        ]);
      });

      it('should allow to unsubscribe', async () => {
        const eventManager = new EventManager();
        const unsubscribe = eventManager.on(FirstEvent, (event) => void event.getCalls().push('x'));
        unsubscribe();

        expect((await eventManager.emit(new FirstEvent({ calls: [] }))).getCalls()).toEqual([]);
      });

      it('should call the listeners subscribed with the name of the event', async () => {
        const eventManager = new EventManager();
        const listener = vi.fn();
        eventManager.on(FirstEvent.type, listener);

        const event = await eventManager.emit(new FirstEvent({ calls: [] }));

        expect(listener).toHaveBeenCalledWith(event);
      });
    });
  });
});
