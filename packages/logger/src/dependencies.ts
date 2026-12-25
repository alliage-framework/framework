import { derived, instanceOf } from '@alliage/di';

import { LoggerFactory } from './logger-factory.js';

/**
 * The dependency of a service that logs: its own logger, under the given scope
 */
export function logger(scope: string) {
  return derived(instanceOf(LoggerFactory), (factory) => factory.getLogger(scope));
}
