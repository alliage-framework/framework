import {
  AbstractController,
  HTTP_METHOD,
  RouteHandler,
} from "@alliage/webserver";

import { ActionInput, ActionOutput, Contract } from "./contract.js";

const contracts = new WeakMap<RouteHandler, Contract>();

/**
 * Returns the contract a route handler implements, if any
 * @param handler
 */
export function getContract(handler: RouteHandler) {
  return contracts.get(handler);
}

/**
 * Makes a controller's method the implementation of a contract
 * @param contract
 */
export function Implement<C extends Contract>(contract: C) {
  return <This extends AbstractController>(
    _action: (
      this: This,
      input: ActionInput<C>,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...args: any[]
    ) => Promise<ActionOutput<C>> | ActionOutput<C>,
    context: ClassMethodDecoratorContext<This>
  ) => {
    context.addInitializer(function () {
      // Read from the instance: another decorator may have replaced the method
      const handler = this[context.name as keyof This] as RouteHandler;
      contracts.set(handler, contract);
      this.addRoute(contract.method as HTTP_METHOD, contract.path, handler);
    });
  };
}
