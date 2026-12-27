/* eslint-disable max-classes-per-file */
import { EventManager, PostInitEvent } from '@alliage/lifecycle';
import { AbstractController, AdapterPreControllerEvent, Get } from '@alliage/webserver';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { Guard } from '../decorations';
import { UnknownGuardError } from '../errors';
import { GuardDeniedEvent, GuardPostActivateEvent, GuardPreActivateEvent } from '../events';
import { AbstractGuard, Denial, GuardContext } from '../guard';
import GuardModule, { GUARD_PRIORITY } from '..';

describe('guard', () => {
  describe('GuardModule', () => {
    // Everything that happens to a request, in order
    let calls: string[];
    // What each guard answers, by name
    let answers: Record<string, boolean | Denial | undefined>;

    const createGuard = (name: string, isGlobal = false) =>
      class extends AbstractGuard {
        static guardName = name;

        isGlobal = () => isGlobal;

        canActivate = vi.fn(async (_context: GuardContext) => {
          calls.push(name);
          return (name in answers ? answers[name] : true) as boolean;
        });
      };
    const GlobalGuard = createGuard('global', true);
    const ControllerGuard = createGuard('controller');
    const ActionGuard = createGuard('action');
    const UnusedGuard = createGuard('unused');
    class UnregisteredGuard extends AbstractGuard {
      canActivate = () => true;
    }

    @Guard(ControllerGuard)
    class Controller extends AbstractController {
      @Get('/guarded')
      @Guard(ActionGuard, GlobalGuard)
      guarded() {}

      @Get('/plain')
      plain() {}

      @Get('/unregistered')
      @Guard(UnregisteredGuard)
      unregistered() {}
    }
    class OpenController extends AbstractController {
      @Get('/open')
      open() {}
    }

    const log = { debug: vi.fn() };
    let eventManager: EventManager;
    let guards: AbstractGuard[];
    let serviceContainer: { getAllInstancesOf: any; getInstanceOf: any };
    let module: GuardModule;
    let response: {
      finished: boolean;
      status: number;
      body: unknown;
      isFinished(): boolean;
      getStatus(): number;
      setStatus: any;
      setBody: any;
      end: any;
    };

    const createEvent = (controller: AbstractController, path: string) =>
      new AdapterPreControllerEvent({
        controller,
        handler: controller.getRoutes().find((route) => route[1] === path)![2],
        request: { getMethod: () => 'GET', getPath: () => path } as any,
        response: response as any,
        arguments: [],
        adapter: 'test-adapter',
      });
    const handle = async (path = '/guarded', controller: AbstractController = new Controller()) => {
      const event = createEvent(controller, path);
      await module.handlePreController(event);
      return event;
    };

    beforeEach(() => {
      calls = [];
      answers = {};
      log.debug.mockClear();
      eventManager = new EventManager();
      [GuardPreActivateEvent, GuardPostActivateEvent, GuardDeniedEvent].forEach((event) =>
        eventManager.on(event, (e: { getType(): string }) => {
          calls.push(e.getType().split('/').pop() as string);
        }),
      );
      guards = [new UnusedGuard(), new ActionGuard(), new GlobalGuard(), new ControllerGuard()];
      serviceContainer = {
        getAllInstancesOf: vi.fn(() => guards),
        getInstanceOf: vi.fn((ctor: unknown) =>
          ctor === EventManager ? eventManager : { getLogger: vi.fn(() => log) },
        ),
      };
      response = {
        finished: false,
        status: 200,
        body: undefined,
        isFinished: () => response.finished,
        getStatus: () => response.status,
        setStatus: vi.fn((status: number) => {
          response.status = status;
          return response;
        }),
        setBody: vi.fn((body: unknown) => {
          response.body = body;
          return response;
        }),
        end: vi.fn(() => {
          calls.push('end');
          response.finished = true;
        }),
      };
      module = new GuardModule();
      module.handlePostInit(new PostInitEvent({ serviceContainer } as any));
    });

    describe('#getEventHandlers', () => {
      it('should listen to POST_INIT, and to PRE_CONTROLLER with the priority of the guards', () => {
        expect(GUARD_PRIORITY).toBe(200);
        expect(module.getEventHandlers()).toEqual([
          { type: '@lifecycle/INIT_EVENTS/POST_INIT', listener: module.handlePostInit },
          {
            type: '@webserver/ADAPTER_EVENTS/PRE_CONTROLLER',
            listener: module.handlePreController,
            priority: 200,
          },
        ]);
      });
    });

    describe('#handlePostInit', () => {
      it('should not build the guards before a request needs them', async () => {
        expect(serviceContainer.getAllInstancesOf).not.toHaveBeenCalled();

        await handle();
        await handle();

        expect(serviceContainer.getAllInstancesOf).toHaveBeenCalledTimes(1);
        expect(serviceContainer.getAllInstancesOf).toHaveBeenCalledWith(AbstractGuard);
      });
    });

    describe('#handlePreController', () => {
      it('should ask the global guards, those of the controller, then those of the action, each once', async () => {
        await handle();

        expect(calls).toEqual([
          'PRE_ACTIVATE',
          'global',
          'controller',
          'action',
          'POST_ACTIVATE',
        ]);
        expect(response.end).not.toHaveBeenCalled();
      });

      it('should only ask the guards that apply to the action', async () => {
        await handle('/plain');
        expect(calls).toEqual(['PRE_ACTIVATE', 'global', 'controller', 'POST_ACTIVATE']);

        calls = [];
        await handle('/open', new OpenController());
        expect(calls).toEqual(['PRE_ACTIVATE', 'global', 'POST_ACTIVATE']);
      });

      it('should give the request and the action to the guards and to the events', async () => {
        const events: (GuardPreActivateEvent | GuardPostActivateEvent)[] = [];
        eventManager.on(GuardPreActivateEvent, (event) => void events.push(event));
        eventManager.on(GuardPostActivateEvent, (event) => void events.push(event));

        const event = await handle();
        const context = {
          request: event.getRequest(),
          response: event.getResponse(),
          controller: event.getController(),
          handler: event.getHandler(),
          adapter: 'test-adapter',
        };
        const asked = [guards[2], guards[3], guards[1]];

        asked.forEach((guard) =>
          expect((guard as InstanceType<typeof GlobalGuard>).canActivate).toHaveBeenCalledWith(
            context,
          ),
        );
        events.forEach((activateEvent) => {
          expect(activateEvent.getRequest()).toBe(context.request);
          expect(activateEvent.getResponse()).toBe(context.response);
          expect(activateEvent.getController()).toBe(context.controller);
          expect(activateEvent.getHandler()).toBe(context.handler);
          expect(activateEvent.getAdapter()).toEqual('test-adapter');
          expect(activateEvent.getGuards()).toEqual(asked);
        });
      });

      it('should answer with a 403 and stop at the first guard that refuses the request', async () => {
        answers.controller = false;
        const deniedEvents: GuardDeniedEvent[] = [];
        eventManager.on(GuardDeniedEvent, (event) => void deniedEvents.push(event));

        await handle();

        expect(calls).toEqual(['PRE_ACTIVATE', 'global', 'controller', 'DENIED', 'end']);
        expect(response.status).toBe(403);
        expect(response.body).toEqual('Forbidden');
        expect(deniedEvents[0].getGuard()).toBe(guards[3]);
        expect(deniedEvents[0].getStatus()).toBe(403);
        expect(deniedEvents[0].getBody()).toEqual('Forbidden');
        expect(log.debug).toHaveBeenCalledWith('Request denied', {
          guard: ControllerGuard.name,
          method: 'GET',
          path: '/guarded',
          status: 403,
        });
      });

      it.each([undefined, null, 'yes', 1])(
        'should refuse a request when a guard answers %o',
        async (answer) => {
          answers.global = answer as undefined;

          await handle();

          expect(calls).toEqual(['PRE_ACTIVATE', 'global', 'DENIED', 'end']);
          expect(response.status).toBe(403);
        },
      );

      it('should answer with the status and the body of a denial', async () => {
        answers.global = { status: 401, body: { message: 'Token expired' } };

        await handle();

        expect(response.status).toBe(401);
        expect(response.body).toEqual({ message: 'Token expired' });
      });

      it('should use the standard text of the status of a denial without a body', async () => {
        answers.global = { status: 401 };

        await handle();

        expect(response.status).toBe(401);
        expect(response.body).toEqual('Unauthorized');
      });

      it('should answer with the status and the body a listener of DENIED set', async () => {
        answers.action = false;
        eventManager.on(GuardDeniedEvent, (event) => {
          event.setStatus(404).setBody({ message: 'Not found' });
        });

        await handle();

        expect(response.status).toBe(404);
        expect(response.body).toEqual({ message: 'Not found' });
        expect(log.debug).toHaveBeenCalledWith(
          'Request denied',
          expect.objectContaining({ status: 404 }),
        );
      });

      it('should leave the response of a guard that answered by itself', async () => {
        answers.global = false;
        vi.mocked((guards[2] as InstanceType<typeof GlobalGuard>).canActivate).mockImplementation(
          async ({ response: guardResponse }) => {
            guardResponse.setStatus(302).end();
            return false;
          },
        );

        await handle();

        expect(calls).toEqual(['PRE_ACTIVATE', 'end', 'DENIED']);
        expect(response.status).toBe(302);
        expect(response.setBody).not.toHaveBeenCalled();
        expect(log.debug).toHaveBeenCalledWith(
          'Request denied',
          expect.objectContaining({ status: 302 }),
        );
      });

      it('should ask the guards a listener of PRE_ACTIVATE set', async () => {
        eventManager.on(GuardPreActivateEvent, (event) => {
          event.setGuards([guards[0], ...event.getGuards().slice(1)]);
        });
        const postActivateEvents: GuardPostActivateEvent[] = [];
        eventManager.on(GuardPostActivateEvent, (event) => void postActivateEvents.push(event));

        await handle();

        expect(calls).toEqual([
          'PRE_ACTIVATE',
          'unused',
          'controller',
          'action',
          'POST_ACTIVATE',
        ]);
        expect(postActivateEvents[0].getGuards()).toEqual([guards[0], guards[3], guards[1]]);
      });

      it('should do nothing for a request that is already answered', async () => {
        response.finished = true;

        await handle();

        expect(calls).toEqual([]);
        expect(serviceContainer.getAllInstancesOf).not.toHaveBeenCalled();
      });

      it('should fail when a required guard is not a service', async () => {
        await expect(handle('/unregistered')).rejects.toThrow(UnknownGuardError);
        await expect(handle('/unregistered')).rejects.toThrow(
          'The guard "UnregisteredGuard" required by "Controller" is not a service. Please register it, with @Service or in a module',
        );
        expect(calls).toEqual([]);
      });

      it('should let the error of a guard go on', async () => {
        const error = new Error('unreachable');
        vi.mocked((guards[2] as InstanceType<typeof GlobalGuard>).canActivate).mockRejectedValue(
          error,
        );

        await expect(handle()).rejects.toBe(error);
        expect(calls).toEqual(['PRE_ACTIVATE']);
        expect(response.end).not.toHaveBeenCalled();
      });
    });
  });
});
