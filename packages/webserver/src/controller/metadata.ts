import { AbstractController, RouteHandler } from './abstract-controller.js';

export interface RouteMetadata<T> {
  /**
   * Creates the decorator that attaches a value to an action, or to a controller for all of
   * its actions. An action is a method, or a property that holds a function: what
   * `implement` of the REST API returns
   */
  decorate(
    value: T,
  ): (
    target: unknown,
    context:
      | ClassDecoratorContext
      | ClassMethodDecoratorContext
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      | ClassFieldDecoratorContext<any, (...args: any[]) => unknown>,
  ) => void;

  /**
   * The values of a route, from the least specific to the most: those of the controller,
   * the ones of the classes it extends first, then those of the action. On one target, they
   * are in the order the decorators are written in.
   */
  get(controller: AbstractController, handler: RouteHandler): T[];
}

/**
 * Declares something that can be said about a route with a decorator, and read back by
 * whoever handles a request to that route: a middleware, or a listener of the events of a
 * request, which carry the controller and the handler.
 *
 *   const roles = defineRouteMetadata<string>();
 *   export const Role = roles.decorate;
 *
 *   roles.get(event.getController(), event.getHandler()); // ['admin']
 */
export function defineRouteMetadata<T>(): RouteMetadata<T> {
  const ofControllers = new WeakMap<object, T[]>();
  // By instance: the initializer of a method or of a field decorator runs for each one
  const ofActions = new WeakMap<object, Map<unknown, T[]>>();

  // Decorators are applied from the last one written to the first
  const prepend = <K extends object>(
    values: { get(key: K): T[] | undefined; set(key: K, value: T[]): unknown },
    key: K,
    value: T,
  ) => values.set(key, [value, ...(values.get(key) ?? [])]);

  return {
    decorate: (value) => (target, context) => {
      if (context.kind === 'class') {
        prepend(ofControllers, target as object, value);
      } else {
        context.addInitializer(function (this: unknown) {
          const controller = this as Record<PropertyKey, object>;
          const actions = ofActions.get(controller) ?? new Map<unknown, T[]>();
          ofActions.set(controller, actions);
          // Read from the instance, as the route decorators do: another decorator may have
          // replaced the method, and this is the handler the route is registered with. For a
          // property, the initializer runs once it holds its function
          prepend(actions, controller[context.name], value);
        });
      }
    },

    get(controller, handler) {
      const values: T[] = [];
      for (
        let prototype = Object.getPrototypeOf(controller);
        prototype;
        prototype = Object.getPrototypeOf(prototype)
      ) {
        values.unshift(...(ofControllers.get(prototype.constructor) ?? []));
      }
      return [...values, ...(ofActions.get(controller)?.get(handler) ?? [])];
    },
  };
}
