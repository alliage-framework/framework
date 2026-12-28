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
 * A type as TypeScript infers it for a value that is returned without one: a literal is
 * its primitive (`"rocky"` is a `string`) and a tuple an array of what it holds.
 *
 * A decorator cannot give the method it decorates the type to return: the compiler infers it
 * from the body alone, before the decorator is looked at. So that an action never has to
 * declare the response of its contract, this inferred form is what the decorator accepts.
 */
type Inferred<T> = T extends string
  ? string
  : T extends number
  ? number
  : T extends boolean
  ? boolean
  : T extends bigint
  ? bigint
  : T extends readonly unknown[]
  ? Inferred<T[number]>[]
  : T extends object
  ? { [K in keyof T]: Inferred<T[K]> }
  : T;

/**
 * Makes a controller's method the implementation of a contract. What the method returns is
 * checked against the response of the contract without the method declaring a return type;
 * one that declares `Promise<ActionOutput<typeof contract>>` also has its literal values
 * checked by the compiler, which response validation otherwise does at runtime
 * @param contract
 */
export function Implement<C extends Contract>(contract: C) {
  return <This extends AbstractController>(
    _action: (
      this: This,
      input: ActionInput<C>,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...args: any[]
    ) => Promise<Inferred<ActionOutput<C>>> | Inferred<ActionOutput<C>>,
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
