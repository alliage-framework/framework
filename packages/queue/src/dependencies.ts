import { derived, instanceOf } from '@alliage/di';

import { QueueManager } from './queue.js';

/**
 * The dependency of a service on a queue of the configuration:
 *
 *   @Service('order_service', [queue('emails')])
 *   class OrderService { constructor(private emails: Queue) {} }
 */
export function queue<const Name extends string>(name: Name) {
  return derived(instanceOf(QueueManager), (manager) => manager.get(name));
}
