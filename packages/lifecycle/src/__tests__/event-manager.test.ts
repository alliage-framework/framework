import { describe, it, expect } from 'vitest';

import { EventManager } from '../event-manager';
import { defineEvent, on } from '../events';

class FirstEvent extends defineEvent<{ calls: string[] }>()('@dummy/EVENTS/FIRST') {}
class SecondEvent extends defineEvent<{ calls: string[] }>()('@dummy/EVENTS/SECOND') {}

const emitFirst = async (eventManager: EventManager) =>
  (await eventManager.emit(new FirstEvent({ calls: [] }))).getCalls();

describe('lifecycle/event-manager', () => {
  describe('EventManager', () => {
    describe('#on / #emit', () => {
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

        expect(await emitFirst(eventManager)).toEqual(['listener1', 'listener2']);
      });

      it('should return the event once the listeners have been called', async () => {
        const eventManager = new EventManager();
        const event = new FirstEvent({ calls: [] });

        expect(await eventManager.emit(event)).toBe(event);
      });

      it('should subscribe a binding', async () => {
        const eventManager = new EventManager();
        eventManager.on(on(FirstEvent, (event) => void event.getCalls().push('bound')));

        expect(await emitFirst(eventManager)).toEqual(['bound']);
      });

      it('should refuse to subscribe to what is not a class of events or a binding', () => {
        const eventManager = new EventManager();

        // The name of an event, as events were once subscribed
        expect(() => eventManager.on('@dummy/EVENTS/FIRST', () => {})).toThrow(
          'EventManager.on() takes a class of events (a class with a static "type") or a binding created by on()',
        );
        expect(() => eventManager.on(class {}, () => {})).toThrow(TypeError);
      });

      it('should refuse to emit what is not an event', async () => {
        const eventManager = new EventManager();

        // The name of an event and its arguments, as events were once emitted
        await expect(eventManager.emit('@dummy/EVENTS/FIRST', {})).rejects.toThrow(
          'EventManager.emit() takes an event: emit(new MyEvent(payload))',
        );
        await expect(eventManager.emit(undefined)).rejects.toThrow(TypeError);
      });
    });

    describe('unsubscribing', () => {
      const createListeners = (eventManager: EventManager, names: string[]) =>
        names.map((name) => eventManager.on(FirstEvent, (event) => void event.getCalls().push(name)));

      it('should remove each listener, whatever was unsubscribed before', async () => {
        const eventManager = new EventManager();
        const [unsubscribeA, unsubscribeB] = createListeners(eventManager, ['A', 'B', 'C']);

        unsubscribeA();
        unsubscribeB();

        expect(await emitFirst(eventManager)).toEqual(['C']);
      });

      it('should not remove anything else when called twice', async () => {
        const eventManager = new EventManager();
        const [unsubscribeA] = createListeners(eventManager, ['A', 'B']);

        unsubscribeA();
        unsubscribeA();

        expect(await emitFirst(eventManager)).toEqual(['B']);
      });

      it('should only remove its own subscription of a listener subscribed twice', async () => {
        const eventManager = new EventManager();
        const listener = (event: FirstEvent) => void event.getCalls().push('twice');

        eventManager.on(FirstEvent, listener);
        createListeners(eventManager, ['between']);
        const unsubscribeSecond = eventManager.on(FirstEvent, listener);

        unsubscribeSecond();
        unsubscribeSecond();

        expect(await emitFirst(eventManager)).toEqual(['twice', 'between']);
      });

      it('should still call the other listeners when one unsubscribes itself while called', async () => {
        const eventManager = new EventManager();
        const unsubscribeOnce = eventManager.on(FirstEvent, (event) => {
          event.getCalls().push('once');
          unsubscribeOnce();
        });
        createListeners(eventManager, ['A', 'B']);

        expect(await emitFirst(eventManager)).toEqual(['once', 'A', 'B']);
        expect(await emitFirst(eventManager)).toEqual(['A', 'B']);
      });
    });
  });
});
