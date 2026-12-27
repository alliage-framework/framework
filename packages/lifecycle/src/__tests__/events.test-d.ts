import { describe, it, expectTypeOf } from 'vitest';

import { EventManager } from '../event-manager.js';
import {
  defineEvent,
  EventBinding,
  on,
  LifeCycleInitEvent,
  LifeCycleRunEvent,
  PostInitEvent,
  PreRunEvent,
  RunEvent,
} from '../events.js';
import { AbstractLifeCycleAwareModule } from '../module.js';

type Options = { force: boolean };
type CopyPayload = { path: string; files: string[]; options: Options };

class BeforeCopyEvent extends defineEvent<CopyPayload>()('@dummy/EVENTS/BEFORE_COPY', {
  writable: ['path', 'files'],
  frozen: ['files', 'options'],
}) {
  // The payload stays available to the methods of the class
  countFiles() {
    return this.getWritablePayload().files.length;
  }
}

class AfterCopyEvent extends defineEvent<CopyPayload>()('@dummy/EVENTS/AFTER_COPY') {}

const eventManager = new EventManager();
const payload: CopyPayload = { path: '/tmp', files: [], options: { force: true } };

describe('lifecycle/events (types)', () => {
  describe('defineEvent', () => {
    it('should carry the name of the event', () => {
      expectTypeOf(BeforeCopyEvent.type).toEqualTypeOf<'@dummy/EVENTS/BEFORE_COPY'>();
      expectTypeOf(new BeforeCopyEvent(payload).getType()).toEqualTypeOf<'@dummy/EVENTS/BEFORE_COPY'>();
    });

    it('should have a getter for each field of the payload', () => {
      const event = new AfterCopyEvent(payload);

      expectTypeOf(event.getPath()).toEqualTypeOf<string>();
      expectTypeOf(event.getFiles()).toEqualTypeOf<string[]>();
      expectTypeOf(event.getOptions()).toEqualTypeOf<Options>();
    });

    it('should make read-only what the getter of a frozen field returns', () => {
      const event = new BeforeCopyEvent(payload);

      expectTypeOf(event.getFiles()).toEqualTypeOf<readonly string[]>();
      expectTypeOf(event.getOptions()).toEqualTypeOf<Readonly<Options>>();
    });

    it('should only have a setter for the writable fields', () => {
      const event = new BeforeCopyEvent(payload);

      expectTypeOf(event.setPath).parameters.toEqualTypeOf<[string]>();
      expectTypeOf(event.setPath('/var').setFiles(['a']).getPath()).toEqualTypeOf<string>();
      // @ts-expect-error options is not writable
      event.setOptions({ force: false });
      // @ts-expect-error no field is writable unless listed
      new AfterCopyEvent(payload).setPath('/var');
    });

    it('should keep the methods of the class', () => {
      expectTypeOf(new BeforeCopyEvent(payload).countFiles()).toEqualTypeOf<number>();
    });

    it('should require the whole payload', () => {
      // @ts-expect-error options is missing
      new BeforeCopyEvent({ path: '/tmp', files: [] });
      // @ts-expect-error path is not a number
      new BeforeCopyEvent({ ...payload, path: 1 });
    });

    it('should only accept the fields of the payload as options', () => {
      // @ts-expect-error not a field of the payload
      defineEvent<CopyPayload>()('@dummy/EVENTS/X', { writable: ['nope'] });
      // @ts-expect-error not a field of the payload
      defineEvent<CopyPayload>()('@dummy/EVENTS/X', { frozen: ['nope'] });
    });

    it('should refuse a payload with an optional field', () => {
      // @ts-expect-error the accessors are created from the fields of the payload
      defineEvent<{ path?: string }>();
      defineEvent<{ path: string | undefined }>();
    });
  });

  describe('EventManager', () => {
    it('should give the event of the class to the listener', () => {
      eventManager.on(BeforeCopyEvent, (event) => {
        expectTypeOf(event).toEqualTypeOf<BeforeCopyEvent>();
      });
      eventManager.on(PostInitEvent, (event) => {
        expectTypeOf(event).toEqualTypeOf<PostInitEvent>();
      });
    });

    it('should refuse a listener written for another event', () => {
      // @ts-expect-error a listener of AfterCopyEvent
      eventManager.on(BeforeCopyEvent, (_event: AfterCopyEvent) => {});
      // @ts-expect-error a listener of the init events
      eventManager.on(RunEvent, (_event: LifeCycleInitEvent) => {});
    });

    it('should accept a listener written for the phase of a lifecycle event', () => {
      const listener = (_event: LifeCycleRunEvent) => {};

      eventManager.on(PreRunEvent, listener);
      eventManager.on(RunEvent, listener);
    });

    it('should return the event it emitted', () => {
      expectTypeOf(eventManager.emit(new BeforeCopyEvent(payload))).toEqualTypeOf<
        Promise<BeforeCopyEvent>
      >();
    });

    it('should only emit an event', () => {
      // @ts-expect-error not an event
      eventManager.emit({ path: '/tmp' });
      // @ts-expect-error a class is not an event
      eventManager.emit(BeforeCopyEvent);
      // @ts-expect-error events are not emitted by name
      eventManager.emit('@dummy/EVENTS/BEFORE_COPY', new BeforeCopyEvent(payload));
    });

    it('should only subscribe to a class of events', () => {
      // @ts-expect-error events are not subscribed by name
      eventManager.on('@dummy/EVENTS/BEFORE_COPY', () => {});
    });

    it('should take the priority of a listener as a number', () => {
      eventManager.on(BeforeCopyEvent, () => {}, { priority: 10 });
      // @ts-expect-error a priority is a number
      eventManager.on(BeforeCopyEvent, () => {}, { priority: 'high' });
      // @ts-expect-error the priority of a binding is the one it was created with
      eventManager.on(on(BeforeCopyEvent, () => {}), { priority: 10 });
    });
  });

  describe('on', () => {
    it('should give the event of the class to the listener', () => {
      const binding = on(BeforeCopyEvent, (event) => {
        expectTypeOf(event).toEqualTypeOf<BeforeCopyEvent>();
      });

      expectTypeOf(binding).toEqualTypeOf<EventBinding>();
    });

    it('should refuse a listener written for another event', () => {
      // @ts-expect-error a listener of AfterCopyEvent
      on(BeforeCopyEvent, (_event: AfterCopyEvent) => {});
    });

    it('should take the priority of the listener as a number', () => {
      expectTypeOf(on(BeforeCopyEvent, () => {}, { priority: 10 })).toEqualTypeOf<EventBinding>();
      // @ts-expect-error a priority is a number
      on(BeforeCopyEvent, () => {}, { priority: 'high' });
    });

    it('should only take a class of events', () => {
      // @ts-expect-error a name is not a class of events
      on('@dummy/EVENTS/BEFORE_COPY', () => {});
      // @ts-expect-error a class without a name
      on(class {}, () => {});
    });
  });

  describe('AbstractLifeCycleAwareModule', () => {
    it('should check each handler without an annotation on getEventHandlers()', () => {
      class Module extends AbstractLifeCycleAwareModule {
        getEventHandlers() {
          return [
            on(BeforeCopyEvent, this.handleBeforeCopy),
            on(AfterCopyEvent, (event) => {
              expectTypeOf(event).toEqualTypeOf<AfterCopyEvent>();
            }),
            // @ts-expect-error a handler of BeforeCopyEvent
            on(AfterCopyEvent, this.handleBeforeCopy),
          ];
        }

        handleBeforeCopy = (event: BeforeCopyEvent) => {
          event.setPath('/var');
        };
      }

      expectTypeOf(new Module().getEventHandlers()).toEqualTypeOf<EventBinding[]>();
    });

    it('should refuse a map of handlers by event name', () => {
      class Module extends AbstractLifeCycleAwareModule {
        // @ts-expect-error a list of bindings is expected
        getEventHandlers() {
          return { '@dummy/EVENTS/BEFORE_COPY': () => {} };
        }
      }

      expectTypeOf(Module).toBeConstructibleWith();
    });
  });
});
