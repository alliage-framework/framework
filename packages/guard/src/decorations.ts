import { Class } from '@alliage/di';
import { AbstractController, RouteHandler, defineRouteMetadata } from '@alliage/webserver';

import { AbstractGuard } from './guard.js';

export type GuardClass = Class<AbstractGuard>;

const guards = defineRouteMetadata<GuardClass[]>();

/**
 * Requires guards for an action, or for every action of a controller. A request must pass
 * all of them, in the order they are given in
 */
export function Guard(...guardClasses: GuardClass[]) {
  return guards.decorate(guardClasses);
}

/**
 * The guards `@Guard` requires for an action: those of its controller first, each one once
 */
export function getGuards(controller: AbstractController, handler: RouteHandler) {
  return [...new Set(guards.get(controller, handler).flat())];
}
