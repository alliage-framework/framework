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
 * What implements a contract: it is given the input the contract declares, then the request
 * and the response, and returns the response the contract declares
 */
type Action<C extends Contract> = (
  input: ActionInput<C>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ...args: any[]
) => Promise<ActionOutput<C>> | ActionOutput<C>;

function register(
  controller: AbstractController,
  contract: Contract,
  handler: RouteHandler
) {
  contracts.set(handler, contract);
  controller.addRoute(contract.method as HTTP_METHOD, contract.path, handler);
}

/**
 * Makes a function the implementation of a contract, as a property of a controller:
 *
 *   getUser = implement(this, getUser, async ({ params }) => ({ id: params.id }));
 *
 * The input and what must be returned are typed by the contract: the function declares
 * neither
 * @param controller The controller the action belongs to: `this`
 * @param contract
 * @param action
 * @returns The action
 */
export function implement<C extends Contract>(
  controller: AbstractController,
  contract: C,
  // The contract alone says what `C` is: an action written for it is then typed from it,
  // down to the literals it returns
  action: NoInfer<Action<C>>
): Action<C> {
  register(controller, contract, action as RouteHandler);
  return action;
}

/**
 * Makes a controller's method the implementation of a contract. A method whose input or
 * returned value is not the one of the contract is refused. A decorator cannot type the
 * method it decorates: the method declares its input (`ActionInput<typeof contract>`), and
 * its return type when the compiler would infer a wider one than the contract's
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
      register(this, contract, this[context.name as keyof This] as RouteHandler);
    });
  };
}
