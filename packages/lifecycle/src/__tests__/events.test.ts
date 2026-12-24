import { INITIALIZATION_CONTEXT, Arguments } from '@alliage/framework';
import { ServiceContainer } from '@alliage/di';
import { describe, it, expect } from 'vitest';

import {
  AbstractEvent,
  AbstractWritableEvent,
  LifeCycleInitEvent,
  INIT_EVENTS,
  LifeCycleInstallEvent,
  INSTALL_EVENTS,
  LifeCycleBuildEvent,
  BUILD_EVENTS,
  LifeCycleRunEvent,
  RUN_EVENTS,
  PreInitEvent,
  InitEvent,
  PostInitEvent,
  PreInstallEvent,
  InstallEvent,
  PostInstallEvent,
  PreBuildEvent,
  BuildEvent,
  PostBuildEvent,
  PreRunEvent,
  RunEvent,
  PostRunEvent,
  defineEvent,
  on,
} from '../events';

enum DUMMY_EVENTS {
  EVENT_1 = 'EVENT_1',
  EVENT_2 = 'EVENT_2',
}

type DummyEventPayload = {
  foo: string;
};

describe('lifecycle/events', () => {
  describe('AbstractEvent', () => {
    class DummyEvent extends AbstractEvent<DUMMY_EVENTS, DummyEventPayload> {
      getDummyEventPayload() {
        return this.getPayload();
      }
    }
    const dummyEvent = new DummyEvent(DUMMY_EVENTS.EVENT_1, { foo: 'bar' });

    describe('#getType', () => {
      it('should return the event type passed in the constructor', () => {
        expect(dummyEvent.getType()).toEqual(DUMMY_EVENTS.EVENT_1);
      });
    });

    describe('#getPayload', () => {
      it('should return the payload passed in the constructor', () => {
        expect(dummyEvent.getDummyEventPayload()).toEqual({ foo: 'bar' });
      });

      it('should return a frozen version of the payload', () => {
        expect(() => {
          (dummyEvent.getDummyEventPayload() as { foo: string }).foo = 'test';
        }).toThrow();
      });
    });

    describe('#getParams', () => {
      it('should return the list of params accepted by the "EventManager.emit()" method', () => {
        const params = DummyEvent.getParams(DUMMY_EVENTS.EVENT_2, { foo: 'test' });

        expect(params[0]).toEqual(DUMMY_EVENTS.EVENT_2);

        const event = params[1] as DummyEvent;

        expect(event).toBeInstanceOf(DummyEvent);
        expect(event.getType()).toEqual(DUMMY_EVENTS.EVENT_2);
        expect(event.getDummyEventPayload()).toEqual({ foo: 'test' });
      });
    });
  });

  describe('AbstractWritableEvent', () => {
    class DummyWritableEvent extends AbstractWritableEvent<DUMMY_EVENTS, DummyEventPayload> {
      getDummyEventPayload() {
        return this.getPayload();
      }

      getDummyWritableEventPayload() {
        return this.getWritablePayload();
      }
    }
    const initialPayload = { foo: 'bar' };
    const dummyEvent = new DummyWritableEvent(DUMMY_EVENTS.EVENT_1, initialPayload);

    describe('#getWritableEventPayload', () => {
      it('should return a copy of the payload passed in the constructor', () => {
        expect(dummyEvent.getDummyWritableEventPayload()).toEqual(initialPayload);
        expect(dummyEvent.getDummyWritableEventPayload()).not.toBe(initialPayload);
      });

      it('should return a writable version of the payload', () => {
        expect(() => {
          dummyEvent.getDummyWritableEventPayload().foo = 'test';
        }).not.toThrow();
      });

      it('should not affect the initial payload', () => {
        expect(dummyEvent.getDummyEventPayload()).toEqual(initialPayload);
      });
    });
  });

  describe('lifecycle events', () => {
    const serviceContainer = new ServiceContainer();
    const args = Arguments.create();
    const payload = { serviceContainer, args, env: 'test' };

    it.each([
      [PreInitEvent, INIT_EVENTS.PRE_INIT],
      [InitEvent, INIT_EVENTS.INIT],
      [PostInitEvent, INIT_EVENTS.POST_INIT],
    ])('should have one class of LifeCycleInitEvent for %o', (EventClass, type) => {
      const event = new EventClass({ ...payload, context: INITIALIZATION_CONTEXT.RUN });

      expect(EventClass.type).toEqual(type);
      expect(event).toBeInstanceOf(LifeCycleInitEvent);
      expect(event.getType()).toEqual(type);
      expect(event.getContext()).toEqual(INITIALIZATION_CONTEXT.RUN);
      expect(event.getServiceContainer()).toBe(serviceContainer);
      expect(event.getArguments()).toBe(args);
      expect(event.getEnv()).toEqual('test');
    });

    it.each([
      [PreInstallEvent, LifeCycleInstallEvent, INSTALL_EVENTS.PRE_INSTALL],
      [InstallEvent, LifeCycleInstallEvent, INSTALL_EVENTS.INSTALL],
      [PostInstallEvent, LifeCycleInstallEvent, INSTALL_EVENTS.POST_INSTALL],
      [PreBuildEvent, LifeCycleBuildEvent, BUILD_EVENTS.PRE_BUILD],
      [BuildEvent, LifeCycleBuildEvent, BUILD_EVENTS.BUILD],
      [PostBuildEvent, LifeCycleBuildEvent, BUILD_EVENTS.POST_BUILD],
      [PreRunEvent, LifeCycleRunEvent, RUN_EVENTS.PRE_RUN],
      [RunEvent, LifeCycleRunEvent, RUN_EVENTS.RUN],
      [PostRunEvent, LifeCycleRunEvent, RUN_EVENTS.POST_RUN],
    ])('should have one class for %o, of the class of its phase', (EventClass, PhaseClass, type) => {
      const event = new EventClass(payload);

      expect(EventClass.type).toEqual(type);
      expect(event).toBeInstanceOf(PhaseClass);
      expect(event.getType()).toEqual(type);
      expect(event.getServiceContainer()).toBe(serviceContainer);
      expect(event.getArguments()).toBe(args);
      expect(event.getEnv()).toEqual('test');
    });
  });

  describe('on', () => {
    it('should bind a listener to the name of a class of events', () => {
      const listener = () => {};

      expect(on(PreRunEvent, listener)).toEqual({ type: RUN_EVENTS.PRE_RUN, listener });
    });
  });

  describe('defineEvent', () => {
    type Payload = { path: string; files: string[]; options: { force: boolean } };

    class DefinedEvent extends defineEvent<Payload>()('@dummy/EVENTS/DEFINED', {
      writable: ['path', 'files'],
      frozen: ['files', 'options'],
    }) {
      // A method of the class, next to the accessors
      countFiles() {
        return this.getFiles().length;
      }
    }

    const createEvent = () =>
      new DefinedEvent({ path: '/tmp', files: ['a', 'b'], options: { force: true } });

    it('should create a class of events carrying its name', () => {
      const event = createEvent();

      expect(DefinedEvent.type).toEqual('@dummy/EVENTS/DEFINED');
      expect(event).toBeInstanceOf(AbstractEvent);
      expect(event.getType()).toEqual('@dummy/EVENTS/DEFINED');
    });

    it('should have a getter for each field of the payload', () => {
      const event = createEvent();

      expect(event.getPath()).toEqual('/tmp');
      expect(event.getFiles()).toEqual(['a', 'b']);
      expect(event.getOptions()).toEqual({ force: true });
    });

    it('should freeze what the getter of a frozen field returns', () => {
      const event = createEvent();

      expect(Object.isFrozen(event.getFiles())).toBe(true);
      expect(Object.isFrozen(event.getOptions())).toBe(true);
    });

    it('should have a chainable setter for each writable field', () => {
      const event = createEvent();

      expect(event.setPath('/var').setFiles(['c'])).toBe(event);
      expect(event.getPath()).toEqual('/var');
      expect(event.getFiles()).toEqual(['c']);
    });

    it('should not have a setter for the other fields', () => {
      expect('setOptions' in createEvent()).toBe(false);
    });

    it('should not change the payload it was created with', () => {
      const payload = { path: '/tmp', files: ['a'], options: { force: true } };
      new DefinedEvent(payload).setPath('/var');

      expect(payload.path).toEqual('/tmp');
    });

    it('should keep the methods of the class', () => {
      expect(createEvent().countFiles()).toEqual(2);
    });

    it('should use the default options when none is given', () => {
      class ReadOnlyEvent extends defineEvent<{ path: string }>()('@dummy/EVENTS/READ_ONLY') {}
      const event = new ReadOnlyEvent({ path: '/tmp' });

      expect(event.getPath()).toEqual('/tmp');
      expect('setPath' in event).toBe(false);
    });
  });
});
