import { AbstractController, RouteHandler, defineRouteMetadata } from '@alliage/webserver';

import { Limits, limitsSchema } from './config.js';

// What a decorator does to the limits of a route
const changes = defineRouteMetadata<(limits: Limits) => Limits>();

/**
 * Sets limits for an action, or for every action of a controller: under the name of a limit
 * of the configuration to replace it, under another name to add one
 */
export function Throttle(limits: Limits) {
  // Checked when the class is defined, as the configuration is when it is loaded
  const added = limitsSchema.parse(limits);
  return changes.decorate((current) => ({ ...current, ...added }));
}

/**
 * Exempts an action, or every action of a controller, from the limits of these names; from
 * all of them without a name
 */
export function SkipThrottle(...names: string[]) {
  return changes.decorate((current) =>
    names.length === 0
      ? {}
      : Object.fromEntries(Object.entries(current).filter(([name]) => !names.includes(name))),
  );
}

/**
 * The limits of an action: those given, as its controller then the action itself changed them
 */
export function getLimits(controller: AbstractController, handler: RouteHandler, limits: Limits) {
  return changes.get(controller, handler).reduce((current, change) => change(current), limits);
}
