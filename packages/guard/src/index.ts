import { STATUS_CODES } from 'http';

import { ServiceContainer } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager, PostInitEvent, on } from '@alliage/lifecycle';
import { Logger, LoggerFactory } from '@alliage/logger';
import { AdapterPreControllerEvent } from '@alliage/webserver';

import { getGuards } from './decorations.js';
import { UnknownGuardError } from './errors.js';
import { GuardDeniedEvent, GuardPostActivateEvent, GuardPreActivateEvent } from './events.js';
import { AbstractGuard } from './guard.js';

/**
 * The priority the guards are asked with on the PRE_CONTROLLER event. A listener that must
 * come before them (what counts requests) takes a higher one, a listener that must only see
 * the requests they let through (what answers from a cache) a lower one, above the default
 */
export const GUARD_PRIORITY = 200;

const SCOPE = 'guard';

interface Services {
  guards: AbstractGuard[];
  eventManager: EventManager;
  log: Logger;
}

export default class GuardModule extends AbstractLifeCycleAwareModule {
  private serviceContainer!: ServiceContainer;

  private services?: Services;

  getEventHandlers() {
    return [
      on(PostInitEvent, this.handlePostInit),
      on(AdapterPreControllerEvent, this.handlePreController, { priority: GUARD_PRIORITY }),
    ];
  }

  handlePostInit = (event: PostInitEvent) => {
    this.serviceContainer = event.getServiceContainer();
  };

  /**
   * Asks the guards of the action, and answers the request itself when one refuses it
   */
  handlePreController = async (event: AdapterPreControllerEvent) => {
    const response = event.getResponse();
    // Answered by a listener that came first
    if (response.isFinished()) {
      return;
    }

    const { guards, eventManager, log } = this.getServices();
    const controller = event.getController();
    const context = {
      request: event.getRequest(),
      response,
      controller,
      handler: event.getHandler(),
      adapter: event.getAdapter(),
    };
    const required = getGuards(controller, context.handler).map((guardClass) => {
      const guard = guards.find((candidate) => candidate instanceof guardClass);
      if (!guard) {
        throw new UnknownGuardError(guardClass.name, controller.constructor.name);
      }
      return guard;
    });

    const preActivateEvent = await eventManager.emit(
      new GuardPreActivateEvent({
        ...context,
        guards: [...new Set([...guards.filter((guard) => guard.isGlobal()), ...required])],
      }),
    );
    const asked = preActivateEvent.getGuards();

    for (const guard of asked) {
      const result = await guard.canActivate(context);
      if (result !== true) {
        // Anything that is not a denial is a plain refusal: a guard that forgot to answer
        // must not let the request through
        const { status, body = STATUS_CODES[status] as string } =
          typeof result === 'object' && result !== null ? result : { status: 403 };
        const deniedEvent = await eventManager.emit(
          new GuardDeniedEvent({ ...context, guard, status, body }),
        );
        // A guard may have answered by itself, with a redirection for example
        if (!response.isFinished()) {
          response.setStatus(deniedEvent.getStatus()).setBody(deniedEvent.getBody()).end();
        }
        log.debug('Request denied', {
          guard: guard.constructor.name,
          method: context.request.getMethod(),
          path: context.request.getPath(),
          status: response.getStatus(),
        });
        return;
      }
    }

    await eventManager.emit(new GuardPostActivateEvent({ ...context, guards: [...asked] }));
  };

  /**
   * On the first request: the guards of an application are not built for a script that
   * serves none
   */
  private getServices() {
    this.services ??= {
      guards: this.serviceContainer.getAllInstancesOf(AbstractGuard),
      eventManager: this.serviceContainer.getInstanceOf(EventManager),
      log: this.serviceContainer.getInstanceOf(LoggerFactory).getLogger(SCOPE),
    };
    return this.services;
  }
}

export * from './decorations.js';
export * from './errors.js';
export * from './events.js';
export * from './guard.js';
